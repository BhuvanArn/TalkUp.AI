import {
  type CalendarEvent,
  useCalendarStore,
} from '@/stores/useCalendarStore';
import { useNavigate } from '@tanstack/react-router';
import { useCallback } from 'react';

/**
 * Opens an event: its form, or the application an interview comes from. An
 * event still being created has no form yet.
 */
export const useOpenAgendaEvent = () => {
  const { openModalForEdit } = useCalendarStore();
  const navigate = useNavigate();

  return useCallback(
    (event: CalendarEvent) => {
      if (event.applicationId) {
        void navigate({
          to: '/applications/$applicationId/roadmap',
          params: { applicationId: event.applicationId },
        });
      } else if (event.user_id !== 'temp-user') {
        openModalForEdit(event);
      }
    },
    [navigate, openModalForEdit],
  );
};
