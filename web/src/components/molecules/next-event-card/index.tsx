import { Button } from '@/components/atoms/button';
import { useAgendaEvents } from '@/hooks/calendar/useAgendaEvents';
import { useOpenAgendaEvent } from '@/hooks/calendar/useOpenAgendaEvent';
import { useLocale } from '@/hooks/i18n/useLocale';
import { useApplications } from '@/services/applications/hooks';
import { useCalendarStore } from '@/stores/useCalendarStore';
import { nextEvent } from '@/utils/agenda-events';
import { format, isToday, isTomorrow } from 'date-fns';
import { useTranslation } from 'react-i18next';

/**
 * Column card of the agenda: the first thing still to come, an event or an
 * application's interview, and the way to it.
 */
const NextEventCard = () => {
  const { t } = useTranslation('app');
  const { intlLocale } = useLocale();
  const { hasLoaded, revealEvent } = useCalendarStore();
  const { data: applications } = useApplications();
  const events = useAgendaEvents();
  const openEvent = useOpenAgendaEvent();
  const event = nextEvent(events, new Date());

  // Nothing is said before the events and the interviews are both known: one
  // still to come from the other could be the next.
  if (!hasLoaded || !applications) return null;

  const day = (date: Date) => {
    if (isToday(date)) return t('agenda.nextEvent.today');
    if (isTomorrow(date)) return t('agenda.nextEvent.tomorrow');
    return date.toLocaleDateString(intlLocale, {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
    });
  };

  return (
    <section
      className="p-4 bg-white rounded-card flex flex-col gap-3" // design-ok: the surface of the column's other cards
    >
      <h2 className="text-h5 text-text">{t('agenda.nextEvent.title')}</h2>
      {event ? (
        <>
          <div className="flex flex-col gap-0.5 min-w-0">
            <p className="text-body-m font-semibold text-text break-words">
              {event.title}
            </p>
            <p className="text-body-m text-text-weak first-letter:uppercase">
              {event.allDay
                ? day(event.start)
                : t('agenda.nextEvent.dayAndTime', {
                    day: day(event.start),
                    time: t('agenda.timeRange', {
                      start: format(event.start, 'HH:mm'),
                      end: format(event.end, 'HH:mm'),
                    }),
                  })}
            </p>
            {event.description && (
              <p className="text-body-s text-text-weak line-clamp-2 break-words">
                {event.description}
              </p>
            )}
          </div>
          <Button
            variant="outlined"
            color="neutral"
            className="self-start"
            onClick={() =>
              event.applicationId ? openEvent(event) : revealEvent(event)
            }
          >
            {t(
              event.applicationId
                ? 'agenda.interview.prepare'
                : 'agenda.nextEvent.show',
            )}
          </Button>
        </>
      ) : (
        <p className="text-body-m text-text-weak">
          {t('agenda.nextEvent.empty')}
        </p>
      )}
    </section>
  );
};

export default NextEventCard;
