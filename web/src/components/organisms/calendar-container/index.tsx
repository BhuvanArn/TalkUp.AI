import { useAgendaView } from '@/hooks/calendar/useAgendaView';
import { useLocale } from '@/hooks/i18n/useLocale';
import { useCalendarStore } from '@/stores/useCalendarStore';
import { useTranslation } from 'react-i18next';

import CalendarList from '../calendar-list';
import CalendarTable from '../calendar-table';
import CalendarModal from '../event-modal';

/**
 * The calendar itself, as hours or as a list, with the event form. It says to
 * a screen reader which event it moved to.
 */
const CalendarContainer = () => {
  const { t } = useTranslation('app');
  const { intlLocale } = useLocale();
  const { events, revealedId } = useCalendarStore();
  const { layoutMode } = useAgendaView();
  const revealed = events.find((event) => event.id === revealedId);

  return (
    <div className="h-full flex flex-col min-h-0 overflow-hidden">
      <p className="sr-only" role="status">
        {revealed &&
          t('agenda.shown', {
            title: revealed.title,
            date: revealed.start.toLocaleString(intlLocale, {
              weekday: 'long',
              day: 'numeric',
              month: 'long',
              ...(!revealed.allDay && {
                hour: '2-digit',
                minute: '2-digit',
                // 24 h in every language, like the rest of the agenda.
                hourCycle: 'h23',
              }),
            }),
          })}
      </p>
      {layoutMode === 'table' ? <CalendarTable /> : <CalendarList />}
      <CalendarModal />
    </div>
  );
};

export default CalendarContainer;
