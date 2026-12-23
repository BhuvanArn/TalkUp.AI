import { useCalendarTable } from '@/hooks/calendar/useCalendarTable';
import { useOpeningHour } from '@/hooks/calendar/useOpeningHour';
import { useRevealEvent } from '@/hooks/calendar/useRevealEvent';
import { useLocale } from '@/hooks/i18n/useLocale';
import { CalendarEvent } from '@/stores/useCalendarStore';
import { format, isSameDay } from 'date-fns';
import { useRef } from 'react';
import { Calendar } from 'react-big-calendar';
import withDragAndDrop from 'react-big-calendar/lib/addons/dragAndDrop';

import CalendarTableDayHeader from './CalendarTableDayHeader';
import CalendarTableEventItem from './CalendarTableEventItem';

/**
 * Enhances the Calendar component with drag-and-drop functionality.
 */
const DnDCalendar = withDragAndDrop<CalendarEvent>(Calendar);

/**
 * CalendarTable component that displays a calendar with events.
 *
 * @returns A calendar table component with drag-and-drop and resize functionalities.
 */
const CalendarTable = () => {
  const {
    events,
    culture,
    currentDate,
    weekStart,
    hasLoaded,
    hasWholeDays,
    calendarViewMode,
    localizer,
    onEventResize,
    onEventDrop,
    handleSelectSlot,
    handleSelectEvent,
    isMovable,
    setCurrentDate,
    setCalendarViewMode,
    calendarFormats,
    eventPropGetter,
  } = useCalendarTable();
  const { dateFnsLocale } = useLocale();
  const table = useRef<HTMLDivElement>(null);

  useOpeningHour(
    table,
    calendarViewMode === 'day'
      ? { start: currentDate, days: 1 }
      : { start: weekStart, days: 7 },
    events,
    hasLoaded,
  );
  // After the opening hour, which would undo it.
  useRevealEvent(table);

  return (
    <div
      ref={table}
      className="flex-1 h-full flex flex-col overflow-hidden"
      data-whole-days={hasWholeDays}
    >
      <DnDCalendar
        localizer={localizer}
        culture={culture}
        events={events}
        startAccessor="start"
        endAccessor="end"
        draggableAccessor={isMovable}
        resizableAccessor={isMovable}
        style={{ height: '100%' }}
        onSelectSlot={handleSelectSlot}
        onSelectEvent={handleSelectEvent}
        onKeyPressEvent={(event, key) => {
          const { key: name } = key as unknown as KeyboardEvent;
          if (name === 'Enter' || name === ' ') {
            key.preventDefault();
            handleSelectEvent(event);
          }
        }}
        onEventDrop={onEventDrop}
        onEventResize={onEventResize}
        resizable
        selectable
        date={currentDate}
        onNavigate={(date) => setCurrentDate(date)}
        view={calendarViewMode}
        onView={(view) => setCalendarViewMode(view as 'week' | 'day')}
        views={['week', 'day']}
        toolbar={false}
        formats={calendarFormats}
        components={{
          header: ({ date }) => {
            // The control bar names the day.
            if (calendarViewMode === 'day') return null;
            return (
              <CalendarTableDayHeader
                dayName={format(date, 'EEE', { locale: dateFnsLocale })}
                date={date.getDate()}
                isToday={isSameDay(new Date(), date)}
              />
            );
          },
          event: CalendarTableEventItem,
        }}
        eventPropGetter={eventPropGetter}
        // `useOpeningHour` does.
        enableAutoScroll={false}
        dayLayoutAlgorithm="no-overlap"
        step={15}
        timeslots={8}
      />
    </div>
  );
};

export default CalendarTable;
