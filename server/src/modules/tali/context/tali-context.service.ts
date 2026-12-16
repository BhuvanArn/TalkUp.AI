import { Injectable, Logger, NotFoundException } from "@nestjs/common";

import type { TaliContextRef } from "@entities/taliMessage.entity";

import {
  formatAgendaContext,
  formatNotesContext,
  formatSimulationContext,
} from "../../ai/chat-context";
import { InterviewReadService } from "../../ai/interview-read.service";
import { AgendaService } from "../../agenda/agenda.service";
import { ApplicationsService } from "../../applications/applications.service";
import { NotesService } from "../../notes/notes.service";
import { UsersService } from "../../users/users.service";
import {
  TALI_CONTEXT_MAX_ITEMS,
  TALI_KINDS_REQUIRING_ID,
  TaliContextKind,
} from "../dto/postMessage.dto";
import { TALI_DEFAULT_TIME_ZONE } from "../tali-time";
import {
  applicationLabel,
  formatApplicationContext,
  formatInterviewDaysContext,
  formatOfferContext,
  formatProfileCvContext,
  labelCompanyOf,
} from "./tali-context.formatters";

const DAY_MS = 24 * 60 * 60 * 1000;

/** Days of agenda an `agenda` element reads. */
export const TALI_AGENDA_CONTEXT_DAYS = 30;

/** A resolved element: untrusted data, to be sent to the model as such. */
export interface TaliContextBlock {
  kind: TaliContextKind;
  id?: string;
  /** Built from the database, never from the client or the model. */
  label: string;
  text: string;
  /**
   * What the labels shown to the user are made of (a tool's `labelParams`),
   * also read from the database.
   */
  meta?: { company?: string; title?: string };
}

/** Options of a single read; the defaults are those of a context element. */
export interface TaliReadOptions {
  /** `agenda`: how many days ahead. */
  agendaDays?: number;
  /** The user's IANA time zone, already checked: dates are written in it. */
  timeZone?: string;
}

const companyMeta = (
  app: Parameters<typeof labelCompanyOf>[0] | null,
): TaliContextBlock["meta"] => {
  const company = app ? labelCompanyOf(app) : undefined;
  return company ? { company } : {};
};

export interface TaliResolvedContext {
  blocks: TaliContextBlock[];
  /** Elements that could not be read (missing, deleted, someone else's). */
  skipped: TaliContextRef[];
}

/**
 * Cleans the “Tali reads” row sent by a client: known kinds only, an id where
 * one is needed, the same element once, six at most. This is what gets stored
 * on the message and replayed by a regenerate.
 */
export const normalizeTaliContext = (
  items: { kind: string; id?: string }[] | null | undefined,
): TaliContextRef[] => {
  const kinds = Object.values(TaliContextKind) as string[];
  const seen = new Set<string>();
  const refs: TaliContextRef[] = [];

  for (const item of items ?? []) {
    if (!item || !kinds.includes(item.kind)) continue;
    const kind = item.kind as TaliContextKind;
    const takesId =
      kind !== TaliContextKind.CV && kind !== TaliContextKind.AGENDA;
    const id = takesId && item.id ? item.id : undefined;
    if (!id && TALI_KINDS_REQUIRING_ID.includes(kind)) continue;

    const key = `${kind}:${id ?? ""}`;
    if (seen.has(key)) continue;
    seen.add(key);
    refs.push(id ? { kind, id } : { kind });
    if (refs.length === TALI_CONTEXT_MAX_ITEMS) break;
  }

  return refs;
};

/**
 * Loads what Tali reads, from identifiers, under the caller's ownership.
 *
 * Reading has no side effect: nothing here saves a row or triggers an LLM
 * generation (no CV backfill, no roadmap generation). An element that cannot
 * be read is skipped — it never fails the message.
 */
@Injectable()
export class TaliContextService {
  private readonly logger = new Logger(TaliContextService.name);

  constructor(
    private readonly applications: ApplicationsService,
    private readonly users: UsersService,
    private readonly notes: NotesService,
    private readonly agenda: AgendaService,
    private readonly interviews: InterviewReadService,
  ) {}

  async resolve(
    userId: string,
    refs: TaliContextRef[],
    timeZone: string = TALI_DEFAULT_TIME_ZONE,
  ): Promise<TaliResolvedContext> {
    const results = await Promise.all(
      refs.map(async (ref) => {
        try {
          return await this.read(userId, ref, { timeZone });
        } catch (error) {
          // Kind and error type only: never an id's content, never data.
          this.logger.warn(
            `Tali context element skipped (kind ${ref.kind}): ${(error as Error).name}`,
          );
          return null;
        }
      }),
    );

    const blocks: TaliContextBlock[] = [];
    const skipped: TaliContextRef[] = [];
    results.forEach((block, index) => {
      if (block) blocks.push(block);
      else skipped.push(refs[index]);
    });
    return { blocks, skipped };
  }

  /**
   * Reads one element. Throws when it cannot be read — missing, deleted or
   * someone else's: a `NotFoundException`. Shared by the context of a message,
   * where a failure means "skipped", and by Tali's read tools.
   */
  async read(
    userId: string,
    ref: TaliContextRef,
    options: TaliReadOptions = {},
  ): Promise<TaliContextBlock> {
    const kind = ref.kind as TaliContextKind;
    const base = ref.id ? { kind, id: ref.id } : { kind };

    switch (kind) {
      case TaliContextKind.APPLICATION: {
        const app = await this.applications.findOwnedForRead(
          userId,
          this.requireId(ref),
        );
        return {
          ...base,
          label: applicationLabel(app),
          text: formatApplicationContext(
            app,
            options.timeZone ?? TALI_DEFAULT_TIME_ZONE,
          ),
          meta: companyMeta(app),
        };
      }

      case TaliContextKind.OFFER: {
        // The offer alone: no need for the CV, so no fallback to the profile.
        const app = await this.applications.findOwnedRaw(
          userId,
          this.requireId(ref),
        );
        return {
          ...base,
          label: applicationLabel(app),
          text: formatOfferContext(app),
          meta: companyMeta(app),
        };
      }

      case TaliContextKind.CV: {
        const cv = await this.users.getProfileCv(userId);
        const text = cv ? formatProfileCvContext(cv) : null;
        if (!text) throw new NotFoundException("No profile CV.");
        return { ...base, label: "", text };
      }

      case TaliContextKind.NOTES: {
        if (!ref.id) {
          const notes = await this.notes.findAll(userId, {});
          return {
            ...base,
            label: "",
            text: formatNotesContext(notes, "all"),
            meta: {},
          };
        }
        // Checks the application is the caller's: a foreign id is a 404, not
        // an empty list that would confirm nothing but still be an answer.
        const app = await this.applications.findOwnedRaw(userId, ref.id);
        const notes = await this.notes.findAll(userId, {
          applicationId: ref.id,
        });
        return {
          ...base,
          label: applicationLabel(app),
          text: formatNotesContext(notes, "application"),
          meta: companyMeta(app),
        };
      }

      case TaliContextKind.NOTE: {
        const note = await this.notes.findOne(userId, this.requireId(ref));
        return {
          ...base,
          label: note.title,
          text: formatNotesContext([note], "note"),
          meta: note.title ? { title: note.title } : {},
        };
      }

      case TaliContextKind.AGENDA: {
        const from = new Date();
        const days = options.agendaDays ?? TALI_AGENDA_CONTEXT_DAYS;
        const to = new Date(from.getTime() + days * DAY_MS);
        const timeZone = options.timeZone ?? TALI_DEFAULT_TIME_ZONE;
        // Interviews are set on applications, not as agenda events: without
        // them, "do I have an interview?" read an empty agenda.
        const [events, apps] = await Promise.all([
          this.agenda.listForRange(userId, from, to),
          // The agenda still reads when the applications cannot: without
          // their interviews, not without the events.
          this.applications.listSummariesForUser(userId).catch(() => []),
        ]);
        const interviews = formatInterviewDaysContext(apps, timeZone, from, to);
        return {
          ...base,
          label: "",
          // "No upcoming events" above a list of interviews read as "nothing
          // coming up": with interviews and no event, the interviews alone.
          text:
            interviews && !events.length
              ? interviews
              : [formatAgendaContext(events, timeZone), interviews]
                  .filter(Boolean)
                  .join("\n\n"),
        };
      }

      case TaliContextKind.SIMULATION:
        return this.resolveSimulation(userId, this.requireId(ref));

      default:
        throw new NotFoundException("Unknown context kind.");
    }
  }

  /**
   * `id` is an application id (its latest simulation) or an interview id. The
   * application is tried first: it is what a page sends. Both lookups are
   * silent when they find nothing — an application without a simulation is an
   * ordinary case, read again with every message — and the element is then
   * skipped like any other.
   */
  private async resolveSimulation(
    userId: string,
    id: string,
  ): Promise<TaliContextBlock> {
    const latest = await this.interviews.latestInterviewIdForApplication(
      userId,
      id,
    );
    const interview = await this.interviews.findInterviewWithTranscripts(
      latest ?? id,
      userId,
    );
    if (!interview) throw new NotFoundException("No simulation.");

    const analysis = await this.interviews
      .findVerbalAnalysis(interview.interview_id, userId)
      .catch(() => null);
    const app = interview.application_id
      ? await this.applications
          .findOwnedForRead(userId, interview.application_id)
          .catch(() => null)
      : null;

    return {
      kind: TaliContextKind.SIMULATION,
      id,
      label: app ? applicationLabel(app) : "",
      meta: companyMeta(app),
      text: formatSimulationContext(
        app,
        interview,
        interview.transcripts,
        analysis?.overall_score ?? null,
      ),
    };
  }

  private requireId(ref: TaliContextRef): string {
    if (!ref.id) throw new NotFoundException("Missing id.");
    return ref.id;
  }
}
