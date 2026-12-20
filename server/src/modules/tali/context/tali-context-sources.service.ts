import { BadRequestException, Injectable } from "@nestjs/common";

import type { application } from "@entities/application.entity";

import { InterviewReadService } from "../../ai/interview-read.service";
import {
  ApplicationsService,
  type ApplicationSummary,
} from "../../applications/applications.service";
import { NotesService } from "../../notes/notes.service";
import { UsersService } from "../../users/users.service";
import {
  ContextSourceDto,
  ContextSourcesDto,
  TaliContextSourceKind,
} from "../dto/contextSource.dto";
import {
  companyOf,
  formatProfileCvContext,
  jobTitleOf,
  labelCompanyOf,
} from "./tali-context.formatters";
import { TALI_DEFAULT_TIME_ZONE, taliDayKey } from "../tali-time";

/** Rows of a page of the “Add” menu, at most. */
export const TALI_CONTEXT_SOURCES_PAGE_SIZE = 20;

const toIso = (value: Date | string): string => new Date(value).toISOString();

const time = (value: Date | string | null | undefined): number | null => {
  if (!value) return null;
  const ms = new Date(value).getTime();
  return Number.isNaN(ms) ? null : ms;
};

/** The cursor of a page: the position of its first application, opaque. */
export const encodeSourcesCursor = (offset: number): string =>
  Buffer.from(`o:${offset}`, "utf8").toString("base64url");

/** Only the format we encode is accepted; anything else is a 400. */
export const decodeSourcesCursor = (cursor: string | undefined): number => {
  if (cursor === undefined) return 0;
  const match = /^o:(\d{1,6})$/.exec(
    Buffer.from(cursor, "base64url").toString("utf8"),
  );
  // A base64url round trip rules out padding, other alphabets and junk.
  if (!match || encodeSourcesCursor(Number(match[1])) !== cursor) {
    throw new BadRequestException("Badly formatted cursor.");
  }
  return Number(match[1]);
};

/**
 * A total order: applications with an interview still to come first, the
 * soonest first; then the others, most recently updated first. Ties go by
 * application id. An interview date is a day: today's is still to come, in
 * the given time zone. Paris by default, since this endpoint is not sent the
 * user's: far from Paris, the day can differ for part of the day (in Tokyo
 * an interview stored at local midnight reads as the day before in Paris),
 * and today's interview can then fall back among the others.
 *
 * Pages are cut from it by position (the offset cursor), so they line up only
 * while nothing changes between two requests: an application added or
 * updated, or an interview that passes, shifts the rows, and the next page can
 * repeat or skip some. The web drops a row it already has; a keyset cursor
 * (the sort key of the last application) would remove the limit.
 */
export const orderForSources = <
  T extends Pick<application, "application_id" | "interview_at" | "updated_at">,
>(
  apps: T[],
  now: number,
  timeZone: string = TALI_DEFAULT_TIME_ZONE,
): T[] => {
  const today = taliDayKey(new Date(now), timeZone);
  const byId = (a: T, b: T) =>
    a.application_id < b.application_id
      ? -1
      : a.application_id > b.application_id
        ? 1
        : 0;
  const upcoming: { app: T; at: number }[] = [];
  const rest: T[] = [];
  for (const app of apps) {
    const at = time(app.interview_at);
    if (at !== null && taliDayKey(new Date(at), timeZone) >= today) {
      upcoming.push({ app, at });
    } else {
      rest.push(app);
    }
  }
  upcoming.sort((a, b) => a.at - b.at || byId(a.app, b.app));
  rest.sort(
    (a, b) =>
      (time(b.updated_at) ?? 0) - (time(a.updated_at) ?? 0) || byId(a, b),
  );
  return [...upcoming.map((entry) => entry.app), ...rest];
};

/**
 * What “Add” offers Tali to read, by pages: a light list, no content.
 *
 * The profile CV (first page only), then for each application — the next
 * interview first — the application itself, then its offer, its notes and its
 * latest completed simulation, each only when Tali can read it. A page holds
 * 20 rows at most and never splits an application's rows, so it may stop
 * short of 20. Every row of an application carries its id and a `group`
 * (company, job, interview date) for the web's headings.
 *
 * Reads only, under the caller's ownership: nothing is saved or generated.
 * Labels are built from the database.
 */
@Injectable()
export class TaliContextSourcesService {
  constructor(
    private readonly applications: ApplicationsService,
    private readonly users: UsersService,
    private readonly notes: NotesService,
    private readonly interviews: InterviewReadService,
  ) {}

  async list(userId: string, cursor?: string): Promise<ContextSourcesDto> {
    const offset = decodeSourcesCursor(cursor);
    // Light reads: the applications without their offer text, CV or roadmap,
    // and the notes counted, not read.
    const [cv, apps, notesByApplication, simulations] = await Promise.all([
      offset === 0 ? this.users.getProfileCv(userId) : null,
      this.applications.listSummariesForUser(userId),
      this.notes.countByApplication(userId),
      this.interviews.latestCompletedInterviewsByApplication(userId),
    ]);

    const items: ContextSourceDto[] = [];
    // The same test as the reader: a CV with nothing in it is not offered.
    if (cv && formatProfileCvContext(cv)) {
      items.push({
        kind: TaliContextSourceKind.CV,
        labelKey: "tali.source.cv",
        updatedAt: toIso(cv.updated_at),
      });
    }

    const ordered = orderForSources(apps, Date.now());
    let next = offset;
    while (next < ordered.length) {
      const rows = this.rowsOf(ordered[next], notesByApplication, simulations);
      // An application's rows stay together: the page stops short instead.
      // A page always takes its first application (4 rows at most).
      if (
        items.length > 0 &&
        items.length + rows.length > TALI_CONTEXT_SOURCES_PAGE_SIZE
      ) {
        break;
      }
      items.push(...rows);
      next++;
    }

    return {
      items,
      nextCursor: next < ordered.length ? encodeSourcesCursor(next) : null,
    };
  }

  /** The application, then its offer, notes and simulation when they exist. */
  private rowsOf(
    app: ApplicationSummary,
    notesByApplication: Map<string, { count: number; updatedAt: Date }>,
    simulations: Map<
      string,
      { interview_id: string; created_at: Date; updated_at: Date }
    >,
  ): ContextSourceDto[] {
    const id = app.application_id;
    const job = jobTitleOf(app);
    // Labels name the company, or the job when the company is not known.
    const labelCompany = labelCompanyOf(app);
    const withCompany: Record<string, string> = labelCompany
      ? { company: labelCompany }
      : {};
    const interviewAt = time(app.interview_at);
    const belongs = {
      applicationId: id,
      group: {
        company: companyOf(app) ?? null,
        jobTitle: job ?? null,
        interviewAt:
          interviewAt === null ? null : new Date(interviewAt).toISOString(),
      },
    };
    const jobAndCompany = { ...(job ? { job } : {}), ...withCompany };

    const rows: ContextSourceDto[] = [
      {
        kind: TaliContextSourceKind.APPLICATION,
        id,
        labelKey: "tali.source.application",
        labelParams: jobAndCompany,
        updatedAt: toIso(app.updated_at),
        ...belongs,
      },
    ];

    if (app.offer_details) {
      rows.push({
        kind: TaliContextSourceKind.OFFER,
        id,
        labelKey: "tali.source.offer",
        labelParams: jobAndCompany,
        updatedAt: toIso(app.updated_at),
        ...belongs,
      });
    }

    const appNotes = notesByApplication.get(id);
    if (appNotes) {
      rows.push({
        kind: TaliContextSourceKind.NOTES,
        id,
        labelKey: "tali.source.notes",
        labelParams: { ...withCompany, count: appNotes.count },
        updatedAt: toIso(appNotes.updatedAt),
        ...belongs,
      });
    }

    const simulation = simulations.get(id);
    if (simulation) {
      rows.push({
        kind: TaliContextSourceKind.SIMULATION,
        id: simulation.interview_id,
        labelKey: "tali.source.simulation",
        labelParams: { ...withCompany, date: toIso(simulation.created_at) },
        updatedAt: toIso(simulation.updated_at),
        ...belongs,
      });
    }

    return rows;
  }
}
