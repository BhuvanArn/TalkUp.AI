import { PHONE_QUERY, useMediaQuery } from '@/hooks/ui/useMediaQuery';
import { useCalendarStore } from '@/stores/useCalendarStore';

/**
 * How the agenda is laid out. A phone always gets the week as a list: seven
 * columns do not fit it. The choice made on a wider screen is kept for it.
 */
export const useAgendaView = () => {
  const { calendarViewMode, calendarLayoutMode } = useCalendarStore();
  const isPhone = useMediaQuery(PHONE_QUERY);

  return {
    isPhone,
    viewMode: isPhone ? ('week' as const) : calendarViewMode,
    layoutMode: isPhone ? ('list' as const) : calendarLayoutMode,
  };
};
