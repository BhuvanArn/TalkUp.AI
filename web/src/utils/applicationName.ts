import type { Application } from '@/services/applications/types';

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
