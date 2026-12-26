import { ListEventItem } from '@/components/organisms/calendar-list/types';
import { useLocale } from '@/hooks/i18n/useLocale';
import { useCalendarStore } from '@/stores/useCalendarStore';
import { newEventSlot } from '@/utils/agenda-events';
import { getListWeekDaysData } from '@/utils/calendarUtils';
import { isSameDay, startOfDay } from 'date-fns';
import { useMemo } from 'react';

import { useAgendaEvents, useIsAgendaKnown } from './useAgendaEvents';
import { useAgendaView } from './useAgendaView';
import { useOpenAgendaEvent } from './useOpenAgendaEvent';

/**
 * Custom hook to manage the logic for the CalendarList component.
 * It handles data fetching from the store, filtering events based on the view mode,
 * and providing event handlers for user interactions.
 *
 * @returns An object containing the filtered days data and event handlers.
 */
export const useCalendarList = () => {
  const {
    weekStart,
    openModalForCreation,
    setCalendarViewMode,
    currentDate,
    setCurrentDate,
  } = useCalendarStore();
  const events = useAgendaEvents();
  const isKnown = useIsAgendaKnown();
  const openEvent = useOpenAgendaEvent();
  const { viewMode, isPhone } = useAgendaView();
  const { intlLocale } = useLocale();

  const daysData = useMemo(
    () => getListWeekDaysData(weekStart, events, intlLocale),
    [weekStart, events, intlLocale],
  );

  const filteredDaysData = useMemo(() => {
    if (viewMode === 'day') {
      return daysData.filter((day) => isSameDay(day.fullDate, currentDate));
    }
    // A day gone by with nothing on it only pushes today further down.
    const today = startOfDay(new Date());
    return daysData.filter(
      (day) => day.events.length > 0 || day.fullDate >= today,
    );
  }, [daysData, viewMode, currentDate]);

  const handleEventClick = (event: ListEventItem): void =>
    openEvent(event.originalEvent);

  /**
   * Handles the creation of a new event on a specific date.
   * Offers an hour of that day (see `newEventSlot`) in the creation form.
   *
   * @param date - The date for which to create the event.
   */
  const handleCreateEvent = (date: Date) => {
    const { start, end } = newEventSlot(date, new Date());
    openModalForCreation(start, end);
  };

  /**
   * Handles the click event on a day header.
   * Sets the current date and switches the view mode to 'day'.
   *
   * @param date - The date of the clicked day.
   */
  const handleDayClick = (date: Date) => {
    setCurrentDate(date);
    setCalendarViewMode('day');
  };

  return {
    filteredDaysData,
    isKnown,
    viewMode,
    isPhone,
    handleEventClick,
    handleCreateEvent,
    handleDayClick,
  };
};
