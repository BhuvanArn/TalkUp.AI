import { Button } from '@/components/atoms/button';
import { Icon } from '@/components/atoms/icon';
import AgendaFeedCard from '@/components/molecules/agenda-feed-card';
import CalendarControlBar from '@/components/molecules/calendar-control-bar';
import MiniCalendar from '@/components/molecules/mini-calendar';
import NextEventCard from '@/components/molecules/next-event-card';
import AgendaShareDialog from '@/components/organisms/agenda-share-dialog';
import CalendarContainer from '@/components/organisms/calendar-container';
import { useAgendaView } from '@/hooks/calendar/useAgendaView';
import { useApplications } from '@/services/applications/hooks';
import { useCalendarStore } from '@/stores/useCalendarStore';
import { createAuthGuard } from '@/utils/auth.guards';
import { cn } from '@/utils/cn';
import { createFileRoute } from '@tanstack/react-router';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

export const Route = createFileRoute('/agenda')({
  beforeLoad: createAuthGuard('/agenda'),
  component: Agenda,
  onEnter: () => useCalendarStore.setState({ isOnScreen: true }),
  // Coming back later is not the moment to mark the last event saved again.
  onLeave: () =>
    useCalendarStore.setState({ isOnScreen: false, revealedId: null }),
});

/** An error shows at the top: a phone may be far down the list. */
const bringIntoView = (element: HTMLElement | null) =>
  element?.scrollIntoView({ block: 'nearest' });

/**
 * Agenda page: the calendar, and beside it, or below where there is no room,
 * what comes next, the month and the way to one's own calendar.
 */
export function Agenda() {
  const { t } = useTranslation('app');
  const { fetchEvents, isLoading, hasLoaded, error } = useCalendarStore();
  const { data: applications, isError } = useApplications();
  const { isPhone, layoutMode } = useAgendaView();
  const [isShareOpen, setIsShareOpen] = useState(false);

  useEffect(() => {
    fetchEvents();
  }, [fetchEvents]);

  return (
    // The room left by the nav and Tali, not the window, sets the columns and
    // the margins.
    <div className="@container h-full w-full min-w-0">
      <div className="flex flex-col gap-6 px-4 pt-6 pb-8 @2xl:gap-8 @2xl:px-16 @2xl:pt-11 @2xl:pb-12 @5xl:h-full @5xl:min-h-[42rem]">
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <h1 className="text-h1 text-idle">{t('agenda.title')}</h1>
            <p className="mt-2 text-h6 text-idle">{t('agenda.subtitle')}</p>
          </div>
          <Button
            variant="text"
            color="black"
            className="shrink-0"
            aria-label={t('agenda.feedCard.add')}
            onClick={() => setIsShareOpen(true)}
          >
            <Icon icon="calendar-plus" aria-hidden="true" />
            <span className="hidden sm:inline text-idle text-button-s">
              {t('agenda.feedCard.add')}
            </span>
          </Button>
        </div>

        <div className="grid gap-6 @2xl:rounded-card @2xl:bg-surface-raised @2xl:p-6 @5xl:min-h-0 @5xl:flex-1 @5xl:grid-cols-[minmax(0,1fr)_300px]">
          <div
            className="flex min-w-0 flex-col gap-3 @2xl:rounded-card @2xl:bg-white @2xl:px-6 @2xl:py-4 @5xl:min-h-0" // design-ok: the surface of the page's cards
          >
            <CalendarControlBar />
            {isLoading && !hasLoaded && (
              <p className="text-body-m text-text-weak" role="status">
                {t('agenda.loading')}
              </p>
            )}
            {error && (
              <p
                ref={bringIntoView}
                className="text-body-m text-error"
                role="alert"
              >
                {t(error)}
              </p>
            )}
            {isError && !applications && (
              <p className="text-body-m text-error" role="alert">
                {t('agenda.errors.interviews')}
              </p>
            )}
            <div
              className={cn(
                'min-h-0 @5xl:h-auto @5xl:flex-1',
                // The hours scroll in their own box, the list with the page.
                layoutMode === 'table' && 'h-[40rem]',
              )}
            >
              <CalendarContainer />
            </div>
          </div>

          <div className="grid items-start gap-4 @max-2xl:rounded-card @max-2xl:bg-surface-raised @max-2xl:p-4 @2xl:grid-cols-2 @2xl:gap-6 @5xl:flex @5xl:flex-col @5xl:items-stretch @5xl:overflow-y-auto">
            <NextEventCard />
            {!isPhone && <MiniCalendar />}
            <AgendaFeedCard onOpen={() => setIsShareOpen(true)} />
          </div>
        </div>

        {isShareOpen ? (
          <AgendaShareDialog onClose={() => setIsShareOpen(false)} />
        ) : null}
      </div>
    </div>
  );
}

export default Agenda;
