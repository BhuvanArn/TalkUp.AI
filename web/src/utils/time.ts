import { getLanguage } from '@/i18n';
import { getLocale } from '@/i18n/locale';
import { format } from 'date-fns';
import i18next from 'i18next';

/**
 * `<input type="date">` yields a bare `YYYY-MM-DD`. `new Date(str)` would
 * parse it as UTC midnight, which renders one day earlier west of UTC. Build a
 * LOCAL date instead so the stored ISO round-trips to the calendar day picked.
 */
export const dateInputToIso = (value: string): string => {
  const [year, month, day] = value.split('-').map(Number);
  return new Date(year, month - 1, day).toISOString();
};

/** Whether a date input holds a full day. Typing the year from the keyboard
 * fires a change per digit (0002, 0020, 0202, 2026): only the last is a real
 * date, so anything before 1900 is a year still being typed. */
export const isCompleteDateInput = (value: string): boolean =>
  /^\d{4}-\d{2}-\d{2}$/.test(value) && Number(value.slice(0, 4)) >= 1900;

/** Stored ISO -> the `YYYY-MM-DD` a date input expects, in LOCAL time so it
 * shows the stored calendar day (see above). Empty for no date. */
export const isoToDateInput = (iso: string | null): string =>
  iso ? format(new Date(iso), 'yyyy-MM-dd') : '';

/**
 * Formats a time duration (e.g., seconds) into a human-readable string (e.g., 00:03:45).
 * (Assuming this is your original function)
 */
export const formatTime = (seconds: number): string => {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;

  const pad = (num: number) => String(num).padStart(2, '0');

  return `${pad(h)}:${pad(m)}:${pad(s)}`;
};

/**
 * Converts elapsed time (in seconds) into an ISO 8601 Duration string (e.g., "PT1M30S").
 * (The function I provided in the previous turn)
 */
export const formatDurationISO = (seconds: number): string => {
  const s = Math.floor(seconds % 60);
  const m = Math.floor((seconds / 60) % 60);
  const h = Math.floor(seconds / 3600);

  let duration = 'P';
  duration += 'T';

  if (h > 0) duration += `${h}H`;
  if (m > 0) duration += `${m}M`;
  if (s >= 0) duration += `${s}S`;

  if (duration === 'PT') return 'PT0S';

  return duration;
};

/**
 * Formats a date relative to now (e.g., "Just now", "5h ago", "3d ago", "Jan 15")
 * in the active UI language.
 */
export const formatRelativeDate = (date: Date): string => {
  const now = new Date();
  const diffInMs = now.getTime() - date.getTime();
  const diffInHours = Math.floor(diffInMs / (1000 * 60 * 60));
  const diffInDays = Math.floor(diffInHours / 24);

  if (diffInHours < 1) {
    return i18next.t('app:time.justNow');
  } else if (diffInHours < 24) {
    return i18next.t('app:time.hoursAgo', { hours: diffInHours });
  } else if (diffInDays < 7) {
    return i18next.t('app:time.daysAgo', { days: diffInDays });
  } else {
    return date.toLocaleDateString(getLocale(getLanguage()).intlLocale, {
      month: 'short',
      day: 'numeric',
      year: date.getFullYear() !== now.getFullYear() ? 'numeric' : undefined,
    });
  }
};
