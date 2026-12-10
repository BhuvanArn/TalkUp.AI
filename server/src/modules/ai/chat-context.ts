import type { RoadmapExtraction } from "@common/utils/groqExtraction";
import type { agenda_event } from "@entities/agenda.entity";

/**
 * Compact grounding blocks for the chatbot and for Tali. Each formatter turns
 * owned rows the server already resolved into a short, plain-text section —
 * never raw JSON, always length-capped so a big roadmap or a long notes list
 * can't blow the context window or the token budget.
 *
 * The wording is neutral and in the third person ("Notes for this
 * application:"): a block describes data, not a page someone is looking at,
 * because Tali reads the same blocks from anywhere in the app.
 *
 * These are pure functions of already-owned data: ownership and loading happen
 * upstream (in the resolver), mirroring the #154 pattern.
 */

/** Hard cap per context block, matching the simulation context builder. */
export const MAX_CHAT_CONTEXT_CHARS = 6000;

export const truncateContext = (
  text: string,
  maxChars: number = MAX_CHAT_CONTEXT_CHARS,
): string =>
  text.length <= maxChars ? text : `${text.slice(0, maxChars)}\n…(truncated)`;

const applicationHeading = (app: {
  company_name?: string | null;
  job_title?: string | null;
}): string => {
  const parts = [app.job_title, app.company_name].filter(Boolean);
  return parts.length ? parts.join(" at ") : "untitled";
};

/** Score, summary, gap topics and talking points of a roadmap, one per line. */
export const roadmapLines = (roadmap: RoadmapExtraction): string[] => {
  const lines: string[] = [`Match score: ${roadmap.match_score}/100.`];
  if (roadmap.summary) lines.push(`Summary: ${roadmap.summary}`);

  if (roadmap.topics?.length) {
    lines.push("Preparation topics (priority — title — why):");
    for (const t of roadmap.topics) {
      const gap = t.gap ? " [gap]" : "";
      lines.push(`- ${t.priority}${gap} — ${t.title}: ${t.rationale}`);
    }
  }

  if (roadmap.talking_points?.length) {
    lines.push("Talking points to bring to the interview (mission — angle):");
    for (const p of roadmap.talking_points) {
      lines.push(`- ${p.mission}: ${p.angle}`);
    }
  }

  return lines;
};

/** Roadmap (F6 preparation path) block: score, summary, gap topics, talking points. */
export const formatRoadmapContext = (
  app: { company_name?: string | null; job_title?: string | null },
  roadmap: RoadmapExtraction,
): string => {
  const lines: string[] = [
    `Preparation roadmap for the application: ${applicationHeading(app)}.`,
    ...roadmapLines(roadmap),
  ];

  return truncateContext(lines.join("\n"));
};

/**
 * Next-interview block, for a chat opened away from any application page. It
 * says so plainly (the user is not looking at this application), then gives
 * the roadmap when one was already generated, then the application's job and
 * CV context. It never asks for a roadmap that does not exist yet.
 */
export const formatNextInterviewContext = (
  app: {
    company_name?: string | null;
    job_title?: string | null;
    interview_at?: Date | null;
  },
  applicationContext: string,
  roadmap: RoadmapExtraction | null,
): string => {
  const when = app.interview_at
    ? ` on ${new Date(app.interview_at).toISOString()} (UTC)`
    : "";
  const lines = [
    `The user is not on a page about a specific application. Their next interview is for ${applicationHeading(app)}${when}.`,
  ];
  // Roadmap first: it is short and the most specific, so the cap below cuts
  // the long CV and job-offer text instead.
  if (roadmap)
    lines.push("Their preparation roadmap:", ...roadmapLines(roadmap));
  if (applicationContext) lines.push(applicationContext);
  return truncateContext(lines.join("\n"));
};

/** Simulation debrief block: the interview's score/feedback + transcript turns. */
export const formatSimulationContext = (
  app: { company_name?: string | null; job_title?: string | null } | null,
  interview: {
    status?: string | null;
    score?: number | null;
    feedback?: string | null;
  },
  transcripts: { who_stated?: string | null; content?: string | null }[],
  overallScore?: number | null,
): string => {
  const lines: string[] = [
    `Interview simulation${
      app ? ` for the application: ${applicationHeading(app)}` : ""
    }.`,
  ];
  if (interview.status) lines.push(`Session status: ${interview.status}.`);
  if (typeof interview.score === "number")
    lines.push(`Score: ${interview.score}/100.`);
  if (interview.feedback) lines.push(`Feedback: ${interview.feedback}`);
  if (typeof overallScore === "number")
    lines.push(`Verbal analysis overall score: ${overallScore}/100.`);

  if (transcripts.length) {
    lines.push("Transcript (most recent turns):");
    // Keep the tail — the end of the interview is the most useful to debrief.
    for (const t of transcripts.slice(-12)) {
      const who = t.who_stated === "ai" ? "Interviewer" : "Candidate";
      if (t.content) lines.push(`${who}: ${t.content}`);
    }
  }

  return truncateContext(lines.join("\n"));
};

/** Agenda block: the upcoming events, next one first. */
export const formatAgendaContext = (events: agenda_event[]): string => {
  if (!events.length) {
    return "The agenda has no upcoming events.";
  }
  const lines = ["Upcoming agenda events (soonest first):"];
  for (const e of events) {
    const when = e.start_at
      ? new Date(e.start_at).toISOString()
      : "unknown time";
    const loc = e.location ? ` @ ${e.location}` : "";
    lines.push(`- ${when}: ${e.title}${loc}`);
  }
  return truncateContext(lines.join("\n"));
};

const stripHtml = (html: string | null | undefined): string =>
  (html ?? "")
    .replace(/<[^>]*>/g, " ")
    .replace(/\s+/g, " ")
    .trim();

/**
 * Notes block. A single note ("note" scope) is grounded in full — questions
 * will be about its body. A list is grounded as titles + short previews, since
 * it only needs to support "which note said…".
 */
export const formatNotesContext = (
  notes: { title: string; content?: string | null }[],
  scope: "note" | "application" | "all",
): string => {
  if (!notes.length) {
    if (scope === "note") return "The note is empty.";
    return scope === "application"
      ? "There are no notes for this application yet."
      : "There are no notes yet.";
  }

  if (scope === "note") {
    const [note] = notes;
    const body = stripHtml(note.content);
    return truncateContext(
      `Note "${note.title}".${
        body ? `\n\nContent:\n${body}` : "\n\nIt has no content yet."
      }`,
    );
  }

  const lines = [
    scope === "application" ? "Notes for this application:" : "Notes:",
  ];
  for (const n of notes.slice(0, 20)) {
    const preview = stripHtml(n.content).slice(0, 200);
    lines.push(`- ${n.title}${preview ? `: ${preview}` : ""}`);
  }
  return truncateContext(lines.join("\n"));
};

/** Wrap a resolved block as a system-prompt suffix, or empty when none. */
export const wrapContextForPrompt = (block: string | null): string =>
  block
    ? `\n\n## Current page context\nUse the following real data about the user's current page or situation to ground your answers. If the user asks about something not covered here, say so briefly.\n\n${block}`
    : "";
