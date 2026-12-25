import { InternalServerErrorException, Logger } from "@nestjs/common";
import Groq from "groq-sdk";

// Cap raw text sent to the LLM to bound token cost on large documents.
export const MAX_LLM_INPUT_CHARS = 8000;

// Fail fast if Groq hangs — every other outbound call in this flow pins a
// timeout, and unbounded LLM calls would tie up request handlers indefinitely.
const GROQ_TIMEOUT_MS = 30000;

// Room for the model's reasoning and its answer. Without it, Groq stops the
// reply at about 3,000 tokens: a preparation path came back cut in the middle.
// Only the tokens really used count against the quota per minute: measured on
// 23/12/2026, a prompt of 3,079 tokens passed with a quota of 8,000.
const MAX_REPLY_TOKENS = 6000;

/** Shape returned by the CV extraction prompt. All fields optional — the model
 * may omit any of them; defaults are applied at persistence time. */
export interface CvExtraction {
  desired_job?: string | null;
  resume?: string | null;
  experiences?: unknown[];
  education?: unknown[];
  technical_skills?: string[];
  languages?: unknown[];
}

/** Shortest CV text worth sending to the LLM, after OCR if it ran. */
export const MIN_CV_EXTRACTABLE_TEXT_CHARS = 80;

export const CV_UNREADABLE_PDF_MESSAGE =
  "Could not read your CV. If it is a scan or a photo, use a sharper, straight and well-lit copy.";

export const CV_LOW_QUALITY_MESSAGE =
  "Could not analyze your CV. Check that the file is your CV and that it is legible, or export it again as a PDF from your editor.";

function hasNonEmptyString(value: unknown): boolean {
  return typeof value === "string" && value.trim().length > 0;
}

function hasNonEmptyListItem(item: unknown): boolean {
  if (item === null || item === undefined) return false;
  if (typeof item === "string") return item.trim().length > 0;
  if (typeof item === "object") {
    return Object.values(item as Record<string, unknown>).some(
      hasNonEmptyString,
    );
  }
  return false;
}

/** True when Groq returned no usable CV fields (typical of unreadable PDFs). */
export function isCvExtractionEmpty(data: CvExtraction): boolean {
  if (hasNonEmptyString(data.desired_job) || hasNonEmptyString(data.resume)) {
    return false;
  }
  if ((data.experiences ?? []).some(hasNonEmptyListItem)) return false;
  if ((data.education ?? []).some(hasNonEmptyListItem)) return false;
  if ((data.technical_skills ?? []).some(hasNonEmptyString)) return false;
  if ((data.languages ?? []).some(hasNonEmptyListItem)) return false;
  return true;
}

/** Shape returned by the job-offer extraction prompt. */
export interface JobOfferExtraction {
  job_title?: string | null;
  company_name?: string | null;
  company_description?: string | null;
  sector?: string | null;
  contract_type?: string | null;
  location?: string | null;
  required_skills?: string[];
  preferred_skills?: string[];
  required_experience?: string | null;
  required_education?: string | null;
  missions?: string[];
  soft_skills?: string[];
  languages_required?: string[];
  salary_range?: string | null;
  company_values?: string[];
  team_description?: string | null;
}

/**
 * What the last simulation that touched a step showed about it. Written by the
 * server after the simulation; the step's own mark stays the candidate's.
 */
export interface RoadmapPractice {
  interview_id: string;
  /** When the simulation took place, ISO 8601. */
  date: string;
  verdict: "solid" | "to_improve";
  /** The candidate's words the verdict rests on, found in the transcript. */
  quote: string;
  /** One sentence: what worked, or what to change. */
  feedback: string;
  /** The candidate has marked the step since: they have made up their mind. */
  answered?: boolean;
}

/** One step on the F6 preparation path. */
export interface RoadmapTopic {
  title: string;
  priority: "HIGH" | "MED" | "LOW";
  rationale: string;
  gap: boolean;
  /**
   * How to work on the step: two or three things to do before the interview.
   * Absent on roadmaps written before the field existed, like `question`.
   */
  actions?: string[];
  /** A question the recruiter could ask on this step. */
  question?: string;
  /** Set by the candidate, never by the LLM. Absent means false. */
  ready?: boolean;
  /** Absent until a simulation touches the step. */
  practice?: RoadmapPractice;
}

const ROADMAP_PRIORITIES: RoadmapTopic["priority"][] = ["HIGH", "MED", "LOW"];

/**
 * Sorts the steps from the most to the least pressing. The page calls the
 * first two "your priorities", so the order must follow the priorities. A sort
 * keeps the order of two steps of the same one.
 */
export const byRoadmapPriority = (a: RoadmapTopic, b: RoadmapTopic): number =>
  ROADMAP_PRIORITIES.indexOf(a.priority) -
  ROADMAP_PRIORITIES.indexOf(b.priority);

/** Something the CV already brings to the job, with its proof in the CV. */
export interface RoadmapStrength {
  title: string;
  evidence: string;
}

/**
 * One forward-looking interview talking point: a real responsibility from the
 * offer plus the candidate's own angle on it, grounded in their CV (it says so
 * when the CV shows nothing of it). Fuels
 * the "Bring these to your interview" section — distinct from `topics`, which
 * are gap-driven prep items.
 */
export interface RoadmapTalkingPoint {
  mission: string;
  angle: string;
  /**
   * Set by the candidate, never by the LLM (backlog R2): the point is ready
   * ("Got it"), or left aside ("Hide"). Absent means false.
   */
  understood?: boolean;
  hidden?: boolean;
}

/** Shape returned by the roadmap generation prompt (F6 preparation path). */
export interface RoadmapExtraction {
  match_score: number;
  summary: string;
  /** Absent on roadmaps written before the field existed. */
  strengths?: RoadmapStrength[];
  topics: RoadmapTopic[];
  /** Forward-looking talking points; empty when the offer lists no missions. */
  talking_points: RoadmapTalkingPoint[];
}

const logger = new Logger("GroqExtraction");

// Groq retires model ids without notice (llama-3.3-70b-versatile 404'd in prod
// once Meta's Llama line was pulled from the platform). Read the id from the
// env at call time so a decommission is a config change, not a redeploy.
const DEFAULT_GROQ_MODEL = "openai/gpt-oss-120b";

/** Chat-completion model id used by every Groq call in the server. */
export function getGroqModel(): string {
  return process.env.GROQ_MODEL || DEFAULT_GROQ_MODEL;
}

// Lazily built so a missing GROQ_API_KEY does not crash app bootstrap — the
// groq-sdk constructor throws on an empty key. Callers surface the failure
// instead of taking the server down.
let groqClient: Groq | undefined;

/**
 * The server's shared Groq client. Its timeout and retries are defaults: a
 * caller with other needs (Tali's stream) passes its own per request.
 */
export function getGroqClient(): Groq {
  if (!groqClient) {
    groqClient = new Groq({
      apiKey: process.env.GROQ_API_KEY,
      timeout: GROQ_TIMEOUT_MS,
    });
  }
  return groqClient;
}

/**
 * Normalises a model reply into parseable JSON. Reasoning models (the default
 * openai/gpt-oss-120b included) usually return their chain of thought in a
 * separate `reasoning` field, but the format is model-dependent — a swap via
 * GROQ_MODEL can put a <think> block or a sentence of prose in `content`. So
 * strip the known wrappers, then fall back to the outermost {...} span.
 */
export function cleanJsonReply(responseText: string): string {
  // Strip only a leading/trailing markdown code fence — a global strip would
  // also delete backticks that appear inside JSON string values (e.g. a code
  // snippet echoed into a description field), corrupting otherwise-valid JSON.
  const cleaned = responseText
    .replace(/<think>[\s\S]*?<\/think>/gi, "")
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/, "")
    .trim();

  // Last resort for prose around the object ("Here is the JSON: {...}"). Only
  // used when the cleaned text is not already valid JSON, so a well-behaved
  // reply is never reshaped.
  try {
    JSON.parse(cleaned);
    return cleaned;
  } catch {
    const start = cleaned.indexOf("{");
    const end = cleaned.lastIndexOf("}");
    return start !== -1 && end > start
      ? cleaned.slice(start, end + 1)
      : cleaned;
  }
}

/**
 * Sends a prompt to Groq, strips any markdown fences from the reply, and parses
 * it as JSON. Throws InternalServerErrorException on empty, cut or unparsable
 * output.
 */
export async function extractWithGroq<T>(prompt: string): Promise<T> {
  const completion = await getGroqClient().chat.completions.create({
    model: getGroqModel(),
    messages: [{ role: "user", content: prompt }],
    temperature: 0,
    max_completion_tokens: MAX_REPLY_TOKENS,
  });

  // Checked first: the start of an answer is not one, and the parse error it
  // ends in says nothing of the cause.
  if (completion.choices[0]?.finish_reason === "length") {
    logger.error(`Groq reply cut at ${MAX_REPLY_TOKENS} tokens`);
    throw new InternalServerErrorException("The AI answer was cut short.");
  }

  const responseText = completion.choices[0]?.message?.content;

  if (!responseText) {
    logger.error("Empty response from Groq");
    throw new InternalServerErrorException("Empty response from AI.");
  }

  try {
    return JSON.parse(cleanJsonReply(responseText)) as T;
  } catch (parseError) {
    // The error class only: its message starts with the reply, which can hold
    // what a CV or a candidate said.
    logger.error(`JSON parse error (${(parseError as Error).name})`);
    throw new InternalServerErrorException("Failed to parse extracted data.");
  }
}
