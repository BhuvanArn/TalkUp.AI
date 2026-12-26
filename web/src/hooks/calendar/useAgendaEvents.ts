import { useApplications } from '@/services/applications/hooks';
import {
  type CalendarEvent,
  useCalendarStore,
} from '@/stores/useCalendarStore';
import { interviewEvents } from '@/utils/agenda-events';
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';

/**
 * The events and the interviews were both read: until then, or if one could
 * not be, nothing says that there is none.
 */
export const useIsAgendaKnown = (): boolean => {
  const { hasLoaded } = useCalendarStore();
  const { data: applications } = useApplications();
  return hasLoaded && !!applications;
};

/**
 * What the agenda shows: the person's events, and the interviews dated on
 * their applications. The latter live on the application and are changed there.
 */
export const useAgendaEvents = (): CalendarEvent[] => {
  const { t } = useTranslation('app');
  const { events } = useCalendarStore();
  const { data: applications } = useApplications();

  return useMemo(
    () => [
      ...interviewEvents(applications ?? [], (name) =>
        name
          ? t('agenda.interview.title', { name })
          : t('agenda.interview.untitled'),
      ),
      ...events,
    ],
    [applications, events, t],
  );
};
