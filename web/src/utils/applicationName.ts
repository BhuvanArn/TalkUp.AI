import type { Application } from '@/services/applications/types';
import { formatJobAtCompany } from '@/utils/jobAtCompany';
import { normalizeText } from '@/utils/normalizeText';

/** Longest name the server accepts, once trimmed (UpdateApplicationStatusDto). */
export const CUSTOM_NAME_MAX_LENGTH = 120;

/**
 * What the app calls an application: the name the user gave it (Figma Ap1),
 * else its company. Null when neither is known; each screen picks its own
 * fallback word.
 */
export const applicationName = (
  app: Pick<Application, 'customName' | 'companyName'>,
): string | null => app.customName?.trim() || app.companyName || null;

/**
 * Longer label of an application, where there is room for the offer: the name
 * the user gave it, else "Job title at Company". Empty when nothing is known.
 * Call it at render time so it follows language changes.
 */
export const applicationTitle = (
  app: Pick<Application, 'customName' | 'jobTitle' | 'companyName'>,
): string =>
  app.customName?.trim() || formatJobAtCompany(app.jobTitle, app.companyName);

/**
 * Second line under `applicationName` on cards and in the table: the job
 * title, led by the company once the application is renamed, so a custom name
 * never hides which company the offer is from.
 */
export const applicationSubtitle = (
  app: Pick<Application, 'customName' | 'jobTitle' | 'companyName'>,
  roleFallback: string,
): string => {
  const role = app.jobTitle || roleFallback;
  const custom = app.customName?.trim();
  // Not when the name is the company itself: it would show twice.
  return custom &&
    app.companyName &&
    normalizeText(custom) !== normalizeText(app.companyName)
    ? `${app.companyName} · ${role}`
    : role;
};
