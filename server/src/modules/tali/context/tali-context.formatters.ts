import { isCvExtractionEmpty } from "@common/utils/groqExtraction";
import type { application } from "@entities/application.entity";
import type { user_cv } from "@entities/userCV.entity";

import {
  MAX_CHAT_CONTEXT_CHARS,
  roadmapLines,
  truncateContext,
} from "../../ai/chat-context";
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

/** Job, offer, CV and — only when it already exists — the roadmap. */
export const formatApplicationContext = (app: application): string => {
  const sections: string[] = [];

  const brief = buildSimulationContextFromApplication(app);
  if (brief) sections.push(brief);

  if (app.roadmap) {
    sections.push(
      ["## Preparation roadmap", ...roadmapLines(app.roadmap)].join("\n"),
    );
  }

  if (!sections.length) {
    return "This application has no job offer, CV or roadmap details yet.";
  }
  return truncateContext(sections.join("\n\n"), TALI_APPLICATION_CONTEXT_CHARS);
};

/** The job offer alone. */
export const formatOfferContext = (app: application): string => {
  if (!app.offer_details) {
    return "This application has no job offer details yet.";
  }
  const brief = buildSimulationContextFromApplication({
    company_name: app.company_name,
    job_title: app.job_title,
    offer_url: app.offer_url,
    offer_details: app.offer_details,
    cv_details: null,
  } as application);
  return truncateContext(brief, MAX_CHAT_CONTEXT_CHARS);
};

/** The profile CV alone, or null when it holds nothing worth reading. */
export const formatProfileCvContext = (cv: user_cv): string | null => {
  const details = {
    desired_job: cv.desired_job,
    resume: cv.resume,
    experiences: cv.experiences,
    education: cv.education,
    technical_skills: cv.technical_skills,
    languages: cv.languages,
  };
  if (isCvExtractionEmpty(details)) return null;

  const brief = buildSimulationContextFromApplication({
    cv_details: details,
  } as application);
  return truncateContext(brief, MAX_CHAT_CONTEXT_CHARS);
};
