import type { RoadmapExtraction } from "@common/utils/groqExtraction";
import type { agenda_event } from "@entities/agenda.entity";

import { formatTaliDateTime } from "../tali/tali-time";

/**
 * Compact grounding blocks for Tali. Each formatter turns owned rows the
 * server already resolved into a short, plain-text section — never raw JSON,
 * always length-capped so a big roadmap or a long notes list can't blow the
 * context window or the token budget.
 *
 * The wording is neutral and in the third person ("Notes for this
 * application:"): a block describes data, not a page someone is looking at,
 * because Tali reads the same blocks from anywhere in the app.
 *
 * These are pure functions of already-owned data: ownership and loading happen
 * upstream (in Tali's context resolver), mirroring the #154 pattern.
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

  // A point the candidate hid does not apply to them (backlog R2): Tali
  // leaves it out. A point marked "Got it" stays, flagged, so Tali can move
  // on to the others.
  const points = (roadmap.talking_points ?? []).filter((p) => !p.hidden);
  if (points.length) {
    lines.push("Talking points to bring to the interview (mission — angle):");
    for (const p of points) {
      const ready = p.understood ? " [the candidate marked it ready]" : "";
      lines.push(`- ${p.mission}${ready}: ${p.angle}`);
    }
  }

  return lines;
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

/**
 * Agenda block: the upcoming events, next one first. Times are written in the
 * user's time zone, with the zone and its offset.
 */
export const formatAgendaContext = (
  events: agenda_event[],
  timeZone: string,
): string => {
  if (!events.length) {
    return "The agenda has no upcoming events.";
  }
  const lines = ["Upcoming agenda events (soonest first):"];
  for (const e of events) {
    const when = formatTaliDateTime(e.start_at, timeZone) ?? "unknown time";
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
