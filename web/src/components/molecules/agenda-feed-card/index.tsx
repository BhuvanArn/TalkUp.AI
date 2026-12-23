import { Button } from '@/components/atoms/button';
import { useAgendaFeed } from '@/hooks/calendar/useAgendaFeed';
import { useTranslation } from 'react-i18next';

/**
 * Column card of the agenda: leads to the private link that shows TalkUp's
 * events in the calendar the person already uses.
 */
export default function AgendaFeedCard({ onOpen }: { onOpen: () => void }) {
  const { t } = useTranslation('app');
  const { query } = useAgendaFeed();
  const hasLink = Boolean(query.data);

  return (
    <section
      className="rounded-card bg-white flex flex-col gap-3 p-4" // design-ok: the surface of the column's other cards
    >
      <h2 className="text-h5 text-text">{t('agenda.feedCard.title')}</h2>
      <p className="text-body-m text-text-weak">
        {t(hasLink ? 'agenda.feedCard.linked' : 'agenda.feedCard.text')}
      </p>
      <Button
        variant="outlined"
        color="neutral"
        className="self-start"
        onClick={onOpen}
      >
        {t(hasLink ? 'agenda.feedCard.manage' : 'agenda.feedCard.add')}
      </Button>
    </section>
  );
}
