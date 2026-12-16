import type { EventFormData } from '@/hooks/calendar/useCalendarEventModal';

// Wall-clock arithmetic, read as UTC: a duration across a daylight saving
// change stays the one the form shows (01:00 to 03:00 stays two hours).
const toWallClock = (day: string, time: string) =>
  Date.parse(`${day}T${time}Z`);

/**
 * Sets the start date or time and moves the end with it, keeping the
 * event's duration. The end stays where it was when the previous range was
 * not valid (end before start, missing day): there is no duration to keep,
 * and submit still refuses an end before the start.
 */
export const changeEventStart = (
  prev: EventFormData,
  field: 'startDate' | 'startTime',
  value: string,
): EventFormData => {
  const next = { ...prev, [field]: value };
  const duration =
    toWallClock(prev.endDate, prev.endTime) -
    toWallClock(prev.startDate, prev.startTime);
  const newStart = toWallClock(next.startDate, next.startTime);
  if (isNaN(duration) || duration < 0 || isNaN(newStart)) {
    return next;
  }
  const newEnd = new Date(newStart + duration).toISOString();
  return {
    ...next,
    endDate: newEnd.slice(0, 10),
    endTime: newEnd.slice(11, 16),
  };
};
