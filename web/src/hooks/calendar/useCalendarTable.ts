import { useLocale } from '@/hooks/i18n/useLocale';
import { SUPPORTED_LANGUAGES } from '@/i18n/config';
import { getLocale } from '@/i18n/locale';
import { CalendarEvent, useCalendarStore } from '@/stores/useCalendarStore';
import { inWholeDayRow, newEventSlot } from '@/utils/agenda-events';
import { format, getDay, isSameDay, parse, startOfWeek } from 'date-fns';
import { useMemo } from 'react';
import { dateFnsLocalizer } from 'react-big-calendar';
import { withDragAndDropProps } from 'react-big-calendar/lib/addons/dragAndDrop';

import { useAgendaEvents } from './useAgendaEvents';
import { useOpenAgendaEvent } from './useOpenAgendaEvent';
import { eventClass } from './useRevealEvent';

/**
 * date-fns locales for react-big-calendar, keyed by `AppLocale.intlLocale`
 * (its `culture`). Built from the app locale table, so a new language needs
 * no change here.
 */
const locales = Object.fromEntries(
  SUPPORTED_LANGUAGES.map((language) => {
    const { intlLocale, dateFnsLocale } = getLocale(language);
    return [intlLocale, dateFnsLocale];
  }),
);

export const useCalendarTable = () => {
  const {
    openModalForCreation,
    updateEvent,
    currentDate,
    weekStart,
    hasLoaded,
    setCurrentDate,
    calendarViewMode,
    setCalendarViewMode,
  } = useCalendarStore();
  const events = useAgendaEvents();
  const handleSelectEvent = useOpenAgendaEvent();
  const { intlLocale } = useLocale();

  const localizer = useMemo(
    () =>
      dateFnsLocalizer({
        format,
        parse,
        // Monday in every language, like the rest of the agenda: `en` starts on
        // Sunday, and the grid would show another week than its title.
        startOfWeek: (date: Date) => startOfWeek(date, { weekStartsOn: 1 }),
        getDay,
        locales,
      }),
    [],
  );

  const onEventResize: withDragAndDropProps['onEventResize'] = (data) => {
    const { event, start, end } = data;
    const e = event as CalendarEvent;
    const startDate = new Date(start);
    const endDate = new Date(end);

    if (!isSameDay(startDate, endDate)) return;

    updateEvent(e.id, {
      start_at: startDate.toISOString(),
      end_at: endDate.toISOString(),
    });
  };

  const onEventDrop: withDragAndDropProps['onEventDrop'] = (data) => {
    const { event, start, end, isAllDay } = data;
    // The form has no whole day either.
    if (isAllDay) return;
    const e = event as CalendarEvent;
    const startDate = new Date(start);
    const endDate = new Date(end);

    if (!isSameDay(startDate, endDate)) return;

    updateEvent(e.id, {
      start_at: startDate.toISOString(),
      end_at: endDate.toISOString(),
      // Said, or an event marked all day keeps the mark.
      all_day: false,
    });
  };

  const handleSelectSlot = ({ start, end }: { start: Date; end: Date }) => {
    // A whole column drawn ends the next day, which the form refuses.
    if (end.getTime() - start.getTime() >= 23 * 60 * 60 * 1000) {
      const slot = newEventSlot(start, new Date());
      openModalForCreation(slot.start, slot.end);
      return;
    }
    openModalForCreation(start, end);
  };

  /** What is above the hours, interviews included, is not moved on the grid. */
  const isMovable = (event: CalendarEvent) => !inWholeDayRow(event);

  const calendarFormats = useMemo(
    () => ({
      timeGutterFormat: (date: Date) => format(date, 'HH:mm'),
      eventTimeRangeFormat: ({ start, end }: { start: Date; end: Date }) =>
        `${format(start, 'HH:mm')} - ${format(end, 'HH:mm')}`,
    }),
    [],
  );

  const eventPropGetter = (event: CalendarEvent) => ({
    className: eventClass(event.id),
    style: { backgroundColor: 'transparent', padding: 0, border: 'none' },
  });

  return {
    // State
    events,
    culture: intlLocale,
    currentDate,
    weekStart,
    hasLoaded,
    calendarViewMode,
    localizer,

    // Event handlers
    onEventResize,
    onEventDrop,
    handleSelectSlot,
    handleSelectEvent,
    isMovable,
    setCurrentDate,
    setCalendarViewMode,

    // Configuration
    calendarFormats,
    eventPropGetter,
  };
};
