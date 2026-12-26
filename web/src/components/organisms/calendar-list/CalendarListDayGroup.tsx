import IconAction from '@/components/atoms/icon-action';
import { useLocale } from '@/hooks/i18n/useLocale';
import { useTranslation } from 'react-i18next';

import CalendarListDayHeader from './CalendarListDayHeader';
import ListEventBlock from './ListEventBlock';
import { CalendarListDayGroupProps } from './types';

/**
 * CalendarListDayGroup component.
 * A day of the calendar list: its name, what it holds, and the way to add to
 * it, always in view (there is no hover on a touch screen).
 *
 * @param props - The properties for the component.
 * @returns The rendered day group component.
 */
const CalendarListDayGroup = ({
  day,
  onEventClick,
  onCreateEvent,
  onDayClick,
}: CalendarListDayGroupProps) => {
  const { t } = useTranslation('app');
  const { intlLocale } = useLocale();

  return (
    <li className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-2 border-b border-border py-2 last:border-b-0 md:grid-cols-[10rem_minmax(0,1fr)_auto]">
      <CalendarListDayHeader day={day} onDayClick={onDayClick} />

      <IconAction
        icon="plus"
        color="text-weak"
        size="sm"
        className="size-10 md:col-start-3"
        onClick={() => onCreateEvent(day.fullDate)}
        aria-label={t('agenda.addEventOn', {
          date: day.fullDate.toLocaleDateString(intlLocale, {
            weekday: 'long',
            day: 'numeric',
            month: 'long',
          }),
        })}
      />

      {day.events.length > 0 && (
        <ul className="col-span-2 flex min-w-0 flex-col gap-1 pb-1 md:col-span-1 md:col-start-2 md:row-start-1 md:pb-0">
          {day.events.map((event) => (
            <li key={event.originalEvent.id}>
              <ListEventBlock
                event={event}
                onClick={() => onEventClick(event)}
              />
            </li>
          ))}
        </ul>
      )}
    </li>
  );
};

export default CalendarListDayGroup;
