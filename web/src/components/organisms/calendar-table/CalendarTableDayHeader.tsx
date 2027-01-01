import { cn } from '@/utils/cn';

import { CalendarTableDayHeaderProps } from './types';

/**
 * CalendarTableDayHeader component to display the header for each day in the calendar.
 *
 * @param param0 Props for the CalendarTableDayHeader component.
 * @returns A styled header for a calendar day.
 */
const CalendarTableDayHeader = ({
  dayName,
  date,
  isToday = false,
}: CalendarTableDayHeaderProps) => (
  <div className="flex flex-col items-center gap-1 pb-2">
    <span className="text-body-s text-text-weak normal-case font-normal">
      {dayName}
    </span>
    <div
      className={cn(
        'size-8 rounded-full flex items-center justify-center text-body-m font-bold',
        isToday ? 'bg-accent text-on-accent' : 'text-text',
      )}
    >
      {date}
    </div>
  </div>
);

export default CalendarTableDayHeader;
