import { cn } from '@/utils/cn';

import { CalendarListDayHeaderProps } from './types';

/**
 * CalendarListDayHeader component.
 * Names a day in the calendar list: over its events on a phone, beside them on
 * a wider screen, where it also opens that day alone.
 *
 * @param props - The properties for the component.
 * @returns The rendered day header component.
 */
const CalendarListDayHeader = ({
  day: { dayName, date, isToday, fullDate },
  onDayClick,
}: CalendarListDayHeaderProps) => {
  const name = (
    <span className="flex items-center gap-2">
      <span
        className={cn(
          'flex size-8 shrink-0 items-center justify-center rounded-full text-body-m font-bold',
          isToday ? 'bg-accent text-on-accent' : 'text-text',
        )}
      >
        {date}
      </span>
      <span className="text-body-m text-text first-letter:uppercase">
        {dayName}
      </span>
    </span>
  );

  return (
    <h3 className="min-w-0" aria-current={isToday ? 'date' : undefined}>
      {onDayClick ? (
        <button
          type="button"
          className="flex min-h-10 w-full items-center rounded-button px-1 text-left cursor-pointer transition-colors hover:bg-surface-hover focus-ring"
          onClick={() => onDayClick(fullDate)}
        >
          {name}
        </button>
      ) : (
        <span className="flex min-h-10 items-center px-1">{name}</span>
      )}
    </h3>
  );
};

export default CalendarListDayHeader;
