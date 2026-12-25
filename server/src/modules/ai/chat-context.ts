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
      const ready = t.ready ? " [the candidate marked it ready]" : "";
      const practice = t.practice
        ? ` [last simulation: ${t.practice.verdict === "solid" ? "solid" : "to work on"} — ${t.practice.feedback}]`
        : "";
      lines.push(
        `- ${t.priority}${gap} — ${t.title}${ready}${practice}: ${t.rationale}`,
      );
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

/**
 * Cap on the lines above the transcript (application, status, score,
 * feedback). A job title is free text, so without it a long one could push the
 * end of the transcript past `MAX_CHAT_CONTEXT_CHARS`.
 */
export const MAX_SIMULATION_HEAD_CHARS = 1300;

/** Room kept for the transcript header and the "Only the last…" note. */
const TRANSCRIPT_HEADER_ROOM = 200;

/**
 * Simulation debrief block: the interview's score and feedback, then the end
 * of the transcript. Both voices are labelled: the simulated recruiter (whose
 * name and gender vary from one simulation to the next) and the candidate,
 * who is the user. The transcript gets whatever room the lines above it leave,
 * and is cut from its start, whole lines at a time, so the end of the
 * interview, the most useful part to debrief, always fits.
 */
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
  const headLines: string[] = [
    `Interview simulation${
      app ? ` for the application: ${applicationHeading(app)}` : ""
    }.`,
  ];
  if (interview.status) headLines.push(`Session status: ${interview.status}.`);
  if (typeof interview.score === "number") {
    headLines.push(`Score: ${interview.score}/100.`);
  }
  if (interview.feedback) headLines.push(`Feedback: ${interview.feedback}`);
  if (typeof overallScore === "number") {
    headLines.push(`Verbal analysis overall score: ${overallScore}/100.`);
  }
  const head = truncateContext(headLines.join("\n"), MAX_SIMULATION_HEAD_CHARS);

  const spoken = transcripts
    .filter((t) => t.content?.trim())
    .map((t) => ({
      label: t.who_stated === "ai" ? "Recruiter: " : "Candidate: ",
      text: t.content!.trim(),
    }));
  if (!spoken.length) return head;

  // Each kept line costs its length plus the newline before it.
  const budget = MAX_CHAT_CONTEXT_CHARS - head.length - TRANSCRIPT_HEADER_ROOM;
  const kept: string[] = [];
  let used = 0;
  for (let i = spoken.length - 1; i >= 0; i--) {
    const line = spoken[i].label + spoken[i].text;
    if (used + line.length + 1 > budget) {
      // A last line longer than the whole budget still shows its end.
      if (!kept.length) {
        const room = budget - spoken[i].label.length - 2; // "…" and newline
        kept.unshift(`${spoken[i].label}…${spoken[i].text.slice(-room)}`);
      }
      break;
    }
    kept.unshift(line);
    used += line.length + 1;
  }

  const lines = [
    head,
    'Transcript ("Recruiter" is the simulated recruiter, "Candidate" is the user):',
  ];
  if (kept.length < spoken.length) {
    lines.push(
      `(Only the last ${kept.length} of ${spoken.length} lines are shown.)`,
    );
  }
  lines.push(...kept);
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
