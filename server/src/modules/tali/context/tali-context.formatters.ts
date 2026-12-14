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

/** An application carries the offer, the CV and the roadmap: a larger cap. */
export const TALI_APPLICATION_CONTEXT_CHARS = 8000;

/** "Product Manager — Qonto", or what is known of it. */
export const applicationLabel = (app: {
  company_name?: string | null;
  job_title?: string | null;
  offer_details?: {
    company_name?: string | null;
    job_title?: string | null;
  } | null;
}): string =>
  [
    app.job_title ?? app.offer_details?.job_title,
    app.company_name ?? app.offer_details?.company_name,
  ]
    .filter(Boolean)
    .join(" — ");

/**
 * The roadmap — only when it already exists — then the job, the offer and the
 * CV. The roadmap comes first so that the cap cuts the long text of an offer
 * or a CV and not it, as in the `next-interview` formatter.
 */
export const formatApplicationContext = (app: application): string => {
  const sections: string[] = [];

  if (app.roadmap) {
    sections.push(
      ["## Preparation roadmap", ...roadmapLines(app.roadmap)].join("\n"),
    );
  }

  const brief = buildSimulationContextFromApplication(app);
  if (brief) sections.push(brief);

  if (!sections.length) {
    return "This application has no job offer, CV or roadmap details yet.";
  }
  return truncateContext(sections.join("\n\n"), TALI_APPLICATION_CONTEXT_CHARS);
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

const isoOrNull = (value: Date | string | null | undefined): string | null => {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
};

/**
 * One line per application, with its id so the model can read it next. The
 * list comes most recently updated first, as `listForUser` returns it.
 */
export const formatApplicationsListContext = (
  apps: Pick<
    application,
    | "application_id"
    | "company_name"
    | "job_title"
    | "status"
    | "interview_at"
    | "applied_at"
    | "offer_details"
  >[],
): string => {
  if (!apps.length) return "No application matches.";

  const lines = [`Applications (${apps.length}, most recently updated first):`];
  for (const app of apps.slice(0, TALI_APPLICATION_LIST_MAX)) {
    const parts = [
      `id: ${app.application_id}`,
      applicationLabel(app) || "untitled",
      `status: ${app.status}`,
    ];
    const interview = isoOrNull(app.interview_at);
    if (interview) parts.push(`interview: ${interview}`);
    const applied = isoOrNull(app.applied_at);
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
