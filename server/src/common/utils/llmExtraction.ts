import { InternalServerErrorException, Logger } from "@nestjs/common";
import type { ChatCompletion } from "openai/resources/chat/completions";

import {
  briefReasoning,
  describeProviderError,
  getLlmClient,
  getLlmModel,
  getLlmProvider,
  isLlmConfigured,
  outputCap,
  replyText,
} from "./llm";

// Cap raw text sent to the LLM to bound token cost on large documents.
export const MAX_LLM_INPUT_CHARS = 8000;

// Room for the model's reasoning and its answer: one of 90 replies of Mistral
// Large 4 spent 5,400 tokens on reasoning alone and was cut at 6,000. A higher
// cap costs nothing on the others: only the tokens really used are billed, or
// count against a quota (measured on Groq, 23/12/2026).
const MAX_REPLY_TOKENS = 12_000;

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

/** True when the LLM returned no usable CV fields (typical of unreadable PDFs). */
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

const logger = new Logger("LlmExtraction");

/** Mistral's other names for an answer that stopped before its end. */
const CUT_SHORT_BY_MISTRAL = ["model_length", "error"];

/**
 * Normalises a model reply into parseable JSON. Reasoning models usually
 * return their chain of thought apart from the answer, but the format is
 * model-dependent: another model can put a <think> block or a sentence of
 * prose in `content`. So strip the known wrappers, then fall back to the
 * outermost {...} span.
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
 * Sends a prompt to the LLM, strips any markdown fences from the reply, and
 * parses it as JSON. Throws InternalServerErrorException on a failed call, and
 * on empty, cut or unparsable output.
 */
export async function extractWithLlm<T>(prompt: string): Promise<T> {
  const model = getLlmModel();
  let completion: ChatCompletion;
  try {
    completion = await getLlmClient().chat.completions.create({
      model,
      messages: [{ role: "user", content: prompt }],
      temperature: 0,
      ...outputCap(MAX_REPLY_TOKENS),
      // gpt-oss keeps its own effort here: a short one was never tried on a CV.
      ...(getLlmProvider() === "mistral" ? briefReasoning(model) : {}),
    });
  } catch (error) {
    // Not the error itself: its message can quote the CV that was sent, and
    // callers log messages.
    logger.error(
      isLlmConfigured()
        ? `LLM call failed: ${describeProviderError(error)}`
        : "LLM call failed: neither MISTRAL_API_KEY nor GROQ_API_KEY is set",
    );
    throw new InternalServerErrorException("The AI could not answer.");
  }

  // Checked first: the start of an answer is not one, and the parse error it
  // ends in says nothing of the cause.
  const finish: string | undefined = completion.choices[0]?.finish_reason;
  if (finish === "length" || CUT_SHORT_BY_MISTRAL.includes(finish ?? "")) {
    logger.error(`LLM reply cut (${finish}, cap ${MAX_REPLY_TOKENS} tokens)`);
    throw new InternalServerErrorException("The AI answer was cut short.");
  }

  const responseText = replyText(completion.choices[0]?.message?.content);

  if (!responseText) {
    logger.error("Empty response from the LLM");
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
