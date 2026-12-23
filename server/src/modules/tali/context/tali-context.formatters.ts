import { ApplicationStatus } from "@common/enums/ApplicationStatus";
import { isCvExtractionEmpty } from "@common/utils/groqExtraction";
import type { application } from "@entities/application.entity";
import type { user_cv } from "@entities/userCV.entity";

import {
  MAX_CHAT_CONTEXT_CHARS,
  roadmapLines,
  truncateContext,
} from "../../ai/chat-context";
import { toCvSnapshot } from "../../applications/cv-snapshot";
import { buildSimulationContextFromApplication } from "../../simulation/simulation-application-context";
import {
  formatTaliDateTime,
  formatTaliInterviewDay,
  taliDayKey,
} from "../tali-time";

/** An application carries the offer, the CV and the roadmap: a larger cap. */
export const TALI_APPLICATION_CONTEXT_CHARS = 8000;

/**
 * The company of an application, as stored or as read in its offer. An empty
 * string counts as missing, here and in `jobTitleOf`.
 */
export const companyOf = (app: {
  company_name?: string | null;
  offer_details?: { company_name?: string | null } | null;
}): string | undefined =>
  app.company_name || app.offer_details?.company_name || undefined;

/** The job title of an application, as stored or as read in its offer. */
export const jobTitleOf = (app: {
  job_title?: string | null;
  offer_details?: { job_title?: string | null } | null;
}): string | undefined =>
  app.job_title || app.offer_details?.job_title || undefined;

/** What `companyOf` and `jobTitleOf` read of an application. */
export type ApplicationNames = Parameters<typeof companyOf>[0] &
  Parameters<typeof jobTitleOf>[0];

/**
 * What a label calls an application: its company or, when the company is not
 * known, its job title. Undefined when neither is.
 */
export const labelCompanyOf = (app: ApplicationNames): string | undefined =>
  companyOf(app) ?? jobTitleOf(app);

/** "Product Manager — Qonto", or what is known of it. */
export const applicationLabel = (app: ApplicationNames): string =>
  [jobTitleOf(app), companyOf(app)].filter(Boolean).join(" — ");

/**
 * The application's status and interview day, then the roadmap — only when it
 * already exists — then the job, the offer and the CV. The roadmap comes before
 * the offer so that the cap cuts the long text of an offer or a CV and not it.
 * Without the interview day, Tali grounded on an application told the user it
 * had no interview.
 */
export const formatApplicationContext = (
  app: application,
  timeZone: string,
  now: Date = new Date(),
): string => {
  const interview = formatTaliInterviewDay(app.interview_at, timeZone, now);
  const header = [
    "## Application",
    // The name the user gave it, which the app shows: Tali can rename it.
    ...(app.custom_name ? [`Name: ${app.custom_name}`] : []),
    `Status: ${app.status}`,
    `Interview: ${interview ?? "no date set"}`,
  ].join("\n");
  const sections: string[] = [];

  if (app.roadmap) {
    sections.push(
      ["## Preparation roadmap", ...roadmapLines(app.roadmap)].join("\n"),
    );
  }

  // Without the roadmap: it is above in full, and the brief would add the steps
  // the recruiter of a simulation has to test.
  const brief = buildSimulationContextFromApplication({
    ...app,
    roadmap: null,
  });
  if (brief) sections.push(brief);

  if (!sections.length) {
    sections.push(
      "This application has no job offer, CV or roadmap details yet.",
    );
  }
  return truncateContext(
    [header, ...sections].join("\n\n"),
    TALI_APPLICATION_CONTEXT_CHARS,
  );
};

/**
 * The interview days of the user's applications from `from`'s day to `to`'s,
 * both included, soonest first, for the agenda block. An interview is a whole
 * day: one on `to`'s day counts even past `to`'s hour, where events stop at
 * `to` itself. A rejected application's interview is
 * left out, as on the web's welcome. Null when there is none: the agenda then
 * says only what it holds.
 */
export const formatInterviewDaysContext = (
  apps: (ApplicationNames & {
    application_id: string;
    status: string;
    interview_at: Date | string | null;
  })[],
  timeZone: string,
  from: Date,
  to: Date,
): string | null => {
  const first = taliDayKey(from, timeZone);
  const last = taliDayKey(to, timeZone);
  const rows = apps
    .filter(
      (app) => app.interview_at && app.status !== ApplicationStatus.REJECTED,
    )
    .map((app) => ({ app, at: new Date(app.interview_at as Date | string) }))
    .filter(({ at }) => !Number.isNaN(at.getTime()))
    .map(({ app, at }) => ({ app, at, day: taliDayKey(at, timeZone) }))
    .filter(({ day }) => day >= first && day <= last)
    .sort((a, b) => a.day.localeCompare(b.day));
  if (!rows.length) return null;

  const lines = [
    "Interviews set on the user's applications (a day, no time):",
    ...rows.map(
      ({ app, at }) =>
        `- ${formatTaliInterviewDay(at, timeZone, from)}: ${applicationLabel(app) || "untitled"} (application id: ${app.application_id})`,
    ),
  ];
  return truncateContext(lines.join("\n"), MAX_CHAT_CONTEXT_CHARS);
};

/** The job offer alone: the application's CV is left out. */
export const formatOfferContext = (
  app: Pick<
    application,
    "company_name" | "job_title" | "offer_url" | "offer_details"
  >,
): string => {
  if (!app.offer_details) {
    return "This application has no job offer details yet.";
  }
  const brief = buildSimulationContextFromApplication({
    company_name: app.company_name,
    job_title: app.job_title,
    offer_url: app.offer_url,
    offer_details: app.offer_details,
  });
  return truncateContext(brief, MAX_CHAT_CONTEXT_CHARS);
};

/** Applications listed by the `list_applications` tool, at most this many. */
export const TALI_APPLICATION_LIST_MAX = 30;

/** How a list of applications was filtered, said at its top. */
export interface ApplicationsListFilter {
  status: string;
  /** Applications the filter left out. */
  others: number;
}

/**
 * One line per application, with its id so the model can read it next. The
 * list comes most recently updated first, as `listForUser` returns it. Dates
 * are written in the user's time zone, and an interview says whether it is
 * past: given only the date, the model still called a past one upcoming. A
 * filtered list says so first, with how many applications it leaves out:
 * otherwise the model takes it for all of them, and denies that the others
 * exist.
 */
export const formatApplicationsListContext = (
  apps: Pick<
    application,
    | "application_id"
    | "custom_name"
    | "company_name"
    | "job_title"
    | "status"
    | "interview_at"
    | "applied_at"
    | "offer_details"
  >[],
  timeZone: string,
  filter?: ApplicationsListFilter,
  now: Date = new Date(),
): string => {
  const note = filter
    ? `Filtered on the status "${filter.status}": ${filter.others} other ` +
      `application${filter.others === 1 ? " is" : "s are"} not listed. ` +
      "To find an application by company, list them without a status."
    : null;
  if (!apps.length) {
    return filter
      ? `No application has the status "${filter.status}".\n${note}`
      : "No application matches.";
  }

  const lines = [`Applications (${apps.length}, most recently updated first):`];
  if (note) lines.unshift(note);
  for (const app of apps.slice(0, TALI_APPLICATION_LIST_MAX)) {
    const parts = [
      `id: ${app.application_id}`,
      applicationLabel(app) || "untitled",
    ];
    if (app.custom_name) parts.push(`name: ${app.custom_name}`);
    parts.push(`status: ${app.status}`);
    const interview = formatTaliInterviewDay(app.interview_at, timeZone, now);
    if (interview) parts.push(`interview: ${interview}`);
    const applied = formatTaliDateTime(app.applied_at, timeZone);
    if (applied) parts.push(`applied: ${applied}`);
    lines.push(`- ${parts.join(" | ")}`);
  }
  if (apps.length > TALI_APPLICATION_LIST_MAX) {
    lines.push(`…and ${apps.length - TALI_APPLICATION_LIST_MAX} more.`);
  }
  return truncateContext(lines.join("\n"), MAX_CHAT_CONTEXT_CHARS);
};

/** The profile CV alone, or null when it holds nothing worth reading. */
export const formatProfileCvContext = (cv: user_cv): string | null => {
  const details = toCvSnapshot(cv);
  if (isCvExtractionEmpty(details)) return null;

  const brief = buildSimulationContextFromApplication({ cv_details: details });
  return truncateContext(brief, MAX_CHAT_CONTEXT_CHARS);
};
