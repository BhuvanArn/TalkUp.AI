import { useLocale } from '@/hooks/i18n/useLocale';
import { useCalendarStore } from '@/stores/useCalendarStore';
import { addDays, endOfWeek, isSameDay, startOfWeek } from 'date-fns';

import { useAgendaView } from './useAgendaView';

const WEEK = { weekStartsOn: 1 } as const;

// In every browser the app supports, but newer than its TypeScript `lib`.
type RangeFormat = Intl.DateTimeFormat & {
  formatRange: (start: Date, end: Date) => string;
};

/** Names the week or day on screen, and moves to the one before or after. */
export const usePeriodNavigation = () => {
  const { currentDate, setCurrentDate } = useCalendarStore();
  const { viewMode, isPhone } = useAgendaView();
  const { intlLocale } = useLocale();

  const weekStart = startOfWeek(currentDate, WEEK);
  const today = new Date();
  const isDay = viewMode === 'day';
  const step = isDay ? 1 : 7;

  const label = isDay
    ? currentDate.toLocaleDateString(intlLocale, {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      })
    : (
        new Intl.DateTimeFormat(intlLocale, {
          day: 'numeric',
          month: isPhone ? 'short' : 'long',
          year: 'numeric',
        }) as RangeFormat
      ).formatRange(weekStart, endOfWeek(currentDate, WEEK));

  return {
    label,
    isDay,
    /** Today is already on screen. */
    showsToday: isDay
      ? isSameDay(currentDate, today)
      : isSameDay(weekStart, startOfWeek(today, WEEK)),
    goToPrevious: () => setCurrentDate(addDays(currentDate, -step)),
    goToNext: () => setCurrentDate(addDays(currentDate, step)),
    goToToday: () => setCurrentDate(new Date()),
  };
};
