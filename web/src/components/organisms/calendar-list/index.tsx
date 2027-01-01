import { useCalendarList } from '@/hooks/calendar/useCalendarList';
import { useRevealEvent } from '@/hooks/calendar/useRevealEvent';
import { useRef } from 'react';
import { useTranslation } from 'react-i18next';

import CalendarListDayGroup from './CalendarListDayGroup';

/**
 * CalendarList component.
 * Displays a list of calendar events grouped by day.
 * It supports viewing a full week or a single day.
 *
 * @returns The rendered CalendarList component.
 */
const CalendarList = () => {
  const { t } = useTranslation('app');
  const list = useRef<HTMLUListElement>(null);
  const {
    filteredDaysData,
    isKnown,
    viewMode,
    isPhone,
    handleEventClick,
    handleCreateEvent,
    handleDayClick,
  } = useCalendarList();
  useRevealEvent(list);

  if (filteredDaysData.length === 0) {
    if (!isKnown) return null;
    return (
      <p className="py-8 text-center text-body-m text-text-weak">
        {t('agenda.emptyWeek')}
      </p>
    );
  }

  return (
    <ul
      ref={list}
      className="flex h-full flex-col overflow-y-auto custom-scrollbar"
    >
      {filteredDaysData.map((day) => (
        <CalendarListDayGroup
          key={day.fullDate.getTime()}
          day={day}
          onEventClick={handleEventClick}
          onCreateEvent={handleCreateEvent}
          onDayClick={
            viewMode === 'week' && !isPhone ? handleDayClick : undefined
          }
        />
      ))}
    </ul>
  );
};

export default CalendarList;
