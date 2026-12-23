import { Button } from '@/components/atoms/button';
import { Icon } from '@/components/atoms/icon';
import AgendaFeedCard from '@/components/molecules/agenda-feed-card';
import CalendarControlBar from '@/components/molecules/calendar-control-bar';
import MiniCalendar from '@/components/molecules/mini-calendar';
import NextEventCard from '@/components/molecules/next-event-card';
import AgendaShareDialog from '@/components/organisms/agenda-share-dialog';
import CalendarContainer from '@/components/organisms/calendar-container';
import { useAgendaView } from '@/hooks/calendar/useAgendaView';
import { useCalendarStore } from '@/stores/useCalendarStore';
import { createAuthGuard } from '@/utils/auth.guards';
import { cn } from '@/utils/cn';
import { createFileRoute } from '@tanstack/react-router';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

export const Route = createFileRoute('/agenda')({
  beforeLoad: createAuthGuard('/agenda'),
  component: Agenda,
});

/**
 * Agenda page: the calendar, and beside it, or below where there is no room,
 * what comes next, the month and the way to one's own calendar.
 */
export function Agenda() {
  const { t } = useTranslation('app');
  const { fetchEvents, isLoading, hasLoaded, error } = useCalendarStore();
  const { isPhone, layoutMode } = useAgendaView();
  const [isShareOpen, setIsShareOpen] = useState(false);

  useEffect(() => {
    fetchEvents();
  }, [fetchEvents]);

  return (
    // The room left by the nav and Tali, not the window, sets the columns.
    <div className="@container h-full w-full min-w-0">
      <div className="flex flex-col gap-6 px-4 pt-6 pb-8 sm:px-8 md:gap-8 md:px-16 md:pt-11 md:pb-12 @5xl:h-full @5xl:min-h-[42rem]">
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <h1 className="text-h1 text-idle">{t('agenda.title')}</h1>
            <p className="mt-2 text-h6 text-idle">{t('agenda.subtitle')}</p>
          </div>
          <Button
            variant="text"
            color="black"
            className="shrink-0"
            aria-label={t('agenda.share')}
            onClick={() => setIsShareOpen(true)}
          >
            <Icon icon="share" aria-hidden="true" />
            <span className="hidden sm:inline text-idle text-button-s">
              {t('agenda.share')}
            </span>
          </Button>
        </div>

        <div className="grid gap-6 md:rounded-card md:bg-surface-raised md:p-6 @5xl:min-h-0 @5xl:flex-1 @5xl:grid-cols-[minmax(0,1fr)_300px]">
          <div
            className="flex min-w-0 flex-col gap-3 md:rounded-card md:bg-white md:px-6 md:py-4 @5xl:min-h-0" // design-ok: the surface of the page's cards
          >
            <CalendarControlBar />
            {isLoading && !hasLoaded && (
              <p className="text-body-m text-text-weak" role="status">
                {t('agenda.loading')}
              </p>
            )}
            {error && (
              <p className="text-body-m text-error" role="alert">
                {t(error)}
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

          <div className="grid items-start gap-4 max-md:rounded-card max-md:bg-surface-raised max-md:p-4 md:grid-cols-2 md:gap-6 @5xl:flex @5xl:flex-col @5xl:items-stretch @5xl:overflow-y-auto">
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
