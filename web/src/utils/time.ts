import { getLanguage } from '@/i18n';
import { getLocale } from '@/i18n/locale';
import i18next from 'i18next';

/** Seconds as `MM:SS`, for a countdown under an hour or so. */
export const formatMinutesSeconds = (seconds: number): string => {
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${pad(Math.floor(seconds / 60))}:${pad(seconds % 60)}`;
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
