import type { EventFormData } from '@/hooks/calendar/useCalendarEventModal';
import { format } from 'date-fns';

const toDateTime = (day: string, time: string) => new Date(`${day}T${time}`);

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
  const oldStart = toDateTime(prev.startDate, prev.startTime);
  const oldEnd = toDateTime(prev.endDate, prev.endTime);
  const newStart = toDateTime(next.startDate, next.startTime);
  const duration = oldEnd.getTime() - oldStart.getTime();
  if (isNaN(duration) || duration < 0 || isNaN(newStart.getTime())) {
    return next;
  }
  const newEnd = new Date(newStart.getTime() + duration);
  return {
    ...next,
    endDate: format(newEnd, 'yyyy-MM-dd'),
    endTime: format(newEnd, 'HH:mm'),
  };
};
