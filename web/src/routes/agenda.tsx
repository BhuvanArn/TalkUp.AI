import { Button } from '@/components/atoms/button';
import { Icon } from '@/components/atoms/icon';
import AgendaFeedCard from '@/components/molecules/agenda-feed-card';
import CalendarControlBar from '@/components/molecules/calendar-control-bar';
import MiniCalendar from '@/components/molecules/mini-calendar';
import NextEventCard from '@/components/molecules/next-event-card';
import AgendaShareDialog from '@/components/organisms/agenda-share-dialog';
import CalendarContainer from '@/components/organisms/calendar-container';
import { useCalendarStore } from '@/stores/useCalendarStore';
import { createAuthGuard } from '@/utils/auth.guards';
import { createFileRoute } from '@tanstack/react-router';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

export const Route = createFileRoute('/agenda')({
  beforeLoad: createAuthGuard('/agenda'),
  component: Agenda,
});

/**
 * Main component for the Agenda page.
 * Displays the main calendar view, a mini-calendar, and the next upcoming event.
 * @returns {JSX.Element} The Agenda page component.
 */
export function Agenda() {
  const { t } = useTranslation('app');
  const { fetchEvents, isLoading, error } = useCalendarStore();
  const [isShareOpen, setIsShareOpen] = useState(false);

  useEffect(() => {
    fetchEvents();
  }, [fetchEvents]);

  return (
    <div className="grid grid-rows-[96px_minmax(0,1fr)] px-4 sm:px-8 md:px-16 pt-11 pb-12 gap-11 h-screen w-full min-w-0">
      {/* Header Section */}
      <div className="w-full min-w-0 flex flex-col justify-center">
        <div className="flex justify-between items-center w-full min-w-0 flex-wrap gap-4">
          <div className="flex items-center gap-4">
            <h1 className="text-h1 text-idle">{t('agenda.title')}</h1>
          </div>
          <div className="flex gap-2">
            <Button
              variant="text"
              color="black"
              aria-label={t('agenda.feedCard.add')}
              onClick={() => setIsShareOpen(true)}
            >
              <Icon icon="calendar-plus" aria-hidden="true" />
              <span className="hidden sm:inline text-idle text-button-s">
                {t('agenda.feedCard.add')}
              </span>
            </Button>
          </div>
        </div>
        <p className="text-idle mt-2 text-h6">{t('agenda.subtitle')}</p>
      </div>

      {/* Main Content Grid */}
      <div className="bg-surface-raised p-8 rounded-[20px] grid grid-cols-[1fr_300px] gap-6 h-full">
        {/* Calendar Column */}
        <div className="bg-white rounded-[10px] px-6 py-3 h-full flex flex-col gap-3 overflow-hidden">
          <CalendarControlBar />
          {isLoading && (
            <p className="text-body-s text-gray-500" role="status">
              {t('agenda.loading')}
            </p>
          )}
          {error && <p className="text-body-s text-red-500">{t(error)}</p>}
          <div className="flex-1 min-h-0">
            <CalendarContainer />
          </div>
        </div>

        {/* Sidebar Column */}
        <div className="flex flex-col space-y-6 overflow-y-auto pr-1">
          <MiniCalendar />

          <AgendaFeedCard onOpen={() => setIsShareOpen(true)} />

          <NextEventCard />
        </div>
      </div>

      {isShareOpen ? (
        <AgendaShareDialog onClose={() => setIsShareOpen(false)} />
      ) : null}
    </div>
  );
}

export default Agenda;
