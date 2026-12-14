import { Injectable } from "@nestjs/common";

import type { application } from "@entities/application.entity";

import { InterviewReadService } from "../../ai/interview-read.service";
import { ApplicationsService } from "../../applications/applications.service";
import { NotesService } from "../../notes/notes.service";
import { UsersService } from "../../users/users.service";
import {
  ContextSourceDto,
  ContextSourcesDto,
  TaliContextSourceKind,
} from "../dto/contextSource.dto";
import { companyOf } from "./tali-context.service";
import { formatProfileCvContext } from "./tali-context.formatters";

/** Rows of the “Add” menu, at most. */
export const TALI_CONTEXT_SOURCES_MAX = 20;

const toIso = (value: Date | string): string => new Date(value).toISOString();

const time = (value: Date | string | null | undefined): number | null => {
  if (!value) return null;
  const ms = new Date(value).getTime();
  return Number.isNaN(ms) ? null : ms;
};

/**
 * Applications with an interview still to come first, the soonest first; then
 * the others in the order they came (most recently updated first).
 */
export const orderForSources = <T extends Pick<application, "interview_at">>(
  apps: T[],
  now: number,
): T[] => {
  const upcoming = apps
    .map((app) => ({ app, at: time(app.interview_at) }))
    .filter(
      (entry): entry is { app: T; at: number } =>
        entry.at !== null && entry.at >= now,
    )
    .sort((a, b) => a.at - b.at)
    .map((entry) => entry.app);
  const rest = apps.filter((app) => !upcoming.includes(app));
  return [...upcoming, ...rest];
};

/**
 * What “Add” offers Tali to read: a light list, no content, 20 rows at most.
 * The profile CV, then for each application — the next interview first — the
 * application itself, then its offer, its notes and its latest simulation,
 * each only when it exists. Every row of an application carries its id and a
 * `group` (company, job, interview date) for the web's headings.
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

  async list(userId: string): Promise<ContextSourcesDto> {
    const [cv, apps, notes, simulations] = await Promise.all([
      this.users.getProfileCv(userId),
      this.applications.listForUser(userId),
      this.notes.findAll(userId, {}),
      this.interviews.latestInterviewsByApplication(userId),
    ]);

    const sources: ContextSourceDto[] = [];
    // The same test as the reader: a CV with nothing in it is not offered.
    if (cv && formatProfileCvContext(cv)) {
      sources.push({
        kind: TaliContextSourceKind.CV,
        labelKey: "tali.source.cv",
        updatedAt: toIso(cv.updated_at),
      });
    }

    const notesByApplication = new Map<
      string,
      { count: number; updatedAt: number }
    >();
    for (const note of notes) {
      if (!note.application_id) continue;
      const entry = notesByApplication.get(note.application_id) ?? {
        count: 0,
        updatedAt: 0,
      };
      entry.count++;
      entry.updatedAt = Math.max(entry.updatedAt, time(note.updated_at) ?? 0);
      notesByApplication.set(note.application_id, entry);
    }

    for (const app of orderForSources(apps, Date.now())) {
      // One row past the cap is enough to know the list was cut.
      if (sources.length > TALI_CONTEXT_SOURCES_MAX) break;
      const id = app.application_id;
      const company = companyOf(app);
      const job = app.job_title || app.offer_details?.job_title || undefined;
      const withCompany: Record<string, string> = company ? { company } : {};
      const interviewAt = time(app.interview_at);
      const belongs = {
        applicationId: id,
        group: {
          company: company ?? null,
          jobTitle: job ?? null,
          interviewAt:
            interviewAt === null ? null : new Date(interviewAt).toISOString(),
        },
      };
      const jobAndCompany = { ...(job ? { job } : {}), ...withCompany };

      sources.push({
        kind: TaliContextSourceKind.APPLICATION,
        id,
        labelKey: "tali.source.application",
        labelParams: jobAndCompany,
        updatedAt: toIso(app.updated_at),
        ...belongs,
      });

      if (app.offer_details) {
        sources.push({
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
        sources.push({
          kind: TaliContextSourceKind.NOTES,
          id,
          labelKey: "tali.source.notes",
          labelParams: { ...withCompany, count: appNotes.count },
          updatedAt: new Date(appNotes.updatedAt).toISOString(),
          ...belongs,
        });
      }

      const simulation = simulations.get(id);
      if (simulation) {
        sources.push({
          kind: TaliContextSourceKind.SIMULATION,
          id: simulation.interview_id,
          labelKey: "tali.source.simulation",
          labelParams: { ...withCompany, date: toIso(simulation.created_at) },
          updatedAt: toIso(simulation.updated_at),
          ...belongs,
        });
      }
    }

    return {
      items: sources.slice(0, TALI_CONTEXT_SOURCES_MAX),
      truncated: sources.length > TALI_CONTEXT_SOURCES_MAX,
    };
  }
}
