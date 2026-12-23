import type { CalendarEvent } from '@/stores/useCalendarStore';
import { inWholeDayRow, isOnDay } from '@/utils/agenda-events';
import { addDays, isWithinInterval, startOfDay } from 'date-fns';
import { type RefObject, useLayoutEffect } from 'react';

/** Nobody plans a night: the grid opens on the morning. */
const OPENING_HOUR = 8;

/**
 * Scrolls the hours of the grid to the useful ones, each time another period
 * comes on screen: the morning, or the first event if it starts earlier, or
 * low enough for the present hour to show.
 */
export const useOpeningHour = (
  container: RefObject<HTMLElement | null>,
  period: { start: Date; days: number },
  events: CalendarEvent[],
  hasLoaded: boolean,
) => {
  const from = startOfDay(period.start).getTime();

  useLayoutEffect(() => {
    const hours =
      container.current?.querySelector<HTMLElement>('.rbc-time-content');
    if (!hours) return;

    const days = Array.from({ length: period.days }, (_, i) =>
      addDays(from, i),
    );
    const first = Math.min(
      OPENING_HOUR,
      ...events
        .filter((e) => !inWholeDayRow(e) && days.some((day) => isOnDay(e, day)))
        .map((e) => e.start.getHours()),
    );
    const hourHeight = hours.scrollHeight / 24;
    const now = new Date();
    const showsToday = isWithinInterval(now, {
      start: from,
      end: addDays(from, period.days),
    });
    const lastRow = Math.floor(hours.clientHeight / hourHeight) - 2;
    const hour = showsToday ? Math.max(first, now.getHours() - lastRow) : first;
    hours.scrollTop = hour * hourHeight;
    // Once per period, and once the events are there: then it is the person's.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [container, from, period.days, hasLoaded]);
};
