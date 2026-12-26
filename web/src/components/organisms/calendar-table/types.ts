import type { CalendarEvent } from '@/stores/useCalendarStore';

export interface CalendarTableDayHeaderProps {
  /** The name of the day (e.g., "Monday"). */
  dayName: string;
  /** The date number (e.g., 10). */
  date: number;
  /** Whether the day is today (for styling). */
  isToday?: boolean;
}

export interface CalendarTableEventItemProps {
  event: CalendarEvent;
  /** Given by the library: it started before the period on screen. */
  continuesPrior?: boolean;
}
