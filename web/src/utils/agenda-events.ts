import type { Application } from '@/services/applications/types';
import type { CalendarEvent } from '@/stores/useCalendarStore';
import { addDays, addHours, isSameDay, min, set, startOfDay } from 'date-fns';

const LAST_MINUTE = { hours: 23, minutes: 59 };

/** The hour a day opens on, and a new event starts at. */
export const DAY_START_HOUR = 9;

/**
 * The dated interviews of the applications, as whole days: only their day is
 * known (see `isDayAhead`). A refused application's is left out, as in the
 * private calendar link.
 */
export const interviewEvents = (
  applications: Application[],
  title: (name: string) => string,
): CalendarEvent[] =>
  applications.flatMap((app) => {
    if (!app.interviewAt || app.status === 'rejected') return [];
    const start = startOfDay(new Date(app.interviewAt));
    const name = app.customName || app.companyName || app.jobTitle || '';
    return [
      {
        id: `interview-${app.applicationId}`,
        event_id: `interview-${app.applicationId}`,
        applicationId: app.applicationId,
        title: title(name),
        // The name may already be the job: said once.
        description: app.jobTitle && app.jobTitle !== name ? app.jobTitle : '',
        start,
        end: addDays(start, 1),
        allDay: true,
        user_id: '',
        created_at: '',
        updated_at: '',
      },
    ];
  });

/** Whether an event shows on a day: it may cover several, or end at midnight. */
export const isOnDay = ({ start, end }: CalendarEvent, day: Date): boolean =>
  isSameDay(start, day) || (start < day && end > startOfDay(day));

/**
 * Whether the grid shows an event above the hours: a whole day, or one that
 * goes past midnight (Tali may make one, the form does not).
 */
export const inWholeDayRow = ({ allDay, start, end }: CalendarEvent): boolean =>
  Boolean(allDay) || !isSameDay(start, end);

/** The first event still to come; a whole day is, until it is over. */
export const nextEvent = (
  events: CalendarEvent[],
  now: Date,
): CalendarEvent | undefined =>
  events
    .filter((event) =>
      event.allDay ? event.end > now || isOnDay(event, now) : event.start > now,
    )
    .sort((a, b) => a.start.getTime() - b.start.getTime())[0];

/**
 * The hour a new event is offered on a day: 9:00, or the next hour today, since
 * a time already gone is never what is wanted. The last hour of the day once in
 * it: an event ends the day it starts.
 */
export const newEventSlot = (
  day: Date,
  now: Date,
): { start: Date; end: Date } => {
  const hour = isSameDay(day, now)
    ? Math.max(DAY_START_HOUR, now.getHours() + 1)
    : DAY_START_HOUR;
  const start = new Date(day);
  start.setHours(Math.min(hour, 23), 0, 0, 0);
  return { start, end: min([addHours(start, 1), set(start, LAST_MINUTE)]) };
};
