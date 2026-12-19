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

  if (roadmap.talking_points?.length) {
    lines.push("Talking points to bring to the interview (mission — angle):");
    for (const p of roadmap.talking_points) {
      lines.push(`- ${p.mission}: ${p.angle}`);
    }
  }

  return lines;
};

/**
 * Room left for the transcript in a simulation block, below
 * `MAX_CHAT_CONTEXT_CHARS` so the score and feedback lines above it always fit.
 */
export const MAX_SIMULATION_TRANSCRIPT_CHARS = 4500;

/**
 * Simulation debrief block: the interview's score and feedback, then the end
 * of the transcript. Both voices are labelled: the simulated recruiter (whose
 * name and gender vary from one simulation to the next) and the candidate,
 * who is the user. The transcript is cut from its start, whole lines at a
 * time, so the end of the interview, the most useful part to debrief, always
 * fits.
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

  const spoken = transcripts
    .filter((t) => t.content?.trim())
    .map(
      (t) =>
        `${t.who_stated === "ai" ? "Recruiter" : "Candidate"}: ${t.content!.trim()}`,
    );
  if (spoken.length) {
    const kept: string[] = [];
    let used = 0;
    for (let i = spoken.length - 1; i >= 0; i--) {
      const cost = spoken[i].length + 1;
      if (used + cost > MAX_SIMULATION_TRANSCRIPT_CHARS) {
        // A last line longer than the whole budget still shows its end.
        if (!kept.length) {
          const label = spoken[i].slice(0, spoken[i].indexOf(": ") + 2);
          const room = MAX_SIMULATION_TRANSCRIPT_CHARS - label.length - 1;
          kept.unshift(`${label}…${spoken[i].slice(-room)}`);
        }
        break;
      }
      kept.unshift(spoken[i]);
      used += cost;
    }
    lines.push(
      'Transcript ("Recruiter" is the simulated recruiter, "Candidate" is the user):',
    );
    if (kept.length < spoken.length) {
      lines.push(
        `(Only the last ${kept.length} of ${spoken.length} lines are shown.)`,
      );
    }
    lines.push(...kept);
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
