import { Icon } from '@/components/atoms/icon';
import type { IconName } from '@/components/atoms/icon/icon-map';
import {
  CopyLink,
  CreateLink,
  LinkActions,
  ShareDialog,
  ShareLinkState,
} from '@/components/molecules/share-dialog';
import {
  useAgendaFeed,
  useIsAgendaFeedChanging,
} from '@/hooks/calendar/useAgendaFeed';
import { useLocale } from '@/hooks/i18n/useLocale';
import type { AgendaFeed } from '@/services/agenda/types';
import { type CalendarLinks, calendarLinks } from '@/utils/calendar-links';
import { formatDistanceToNow } from 'date-fns/formatDistanceToNow';
import type { ParseKeys } from 'i18next';
import { useTranslation } from 'react-i18next';

const CALENDARS: {
  id: Exclude<keyof CalendarLinks, 'feed'>;
  icon: IconName;
  hint?: ParseKeys<'app'>;
}[] = [
  { id: 'google', icon: 'google', hint: 'agenda.shareDialog.googleHint' },
  { id: 'apple', icon: 'apple' },
  { id: 'outlook', icon: 'outlook' },
];

/** What the link shows, and what it never does: said before it exists. */
function Visibility() {
  const { t } = useTranslation('app');
  return (
    <ul className="text-body-m text-text flex flex-col gap-2">
      <li className="flex gap-2">
        <Icon
          icon="eye"
          size="sm"
          aria-hidden="true"
          className="text-text-weak mt-0.5 shrink-0"
        />
        {t('agenda.shareDialog.shown')}
      </li>
      <li className="flex gap-2">
        <Icon
          icon="eye-slash"
          size="sm"
          aria-hidden="true"
          className="text-text-weak mt-0.5 shrink-0"
        />
        {t('agenda.shareDialog.hidden')}
      </li>
    </ul>
  );
}

function CalendarList({ links }: { links: CalendarLinks }) {
  const { t } = useTranslation('app');
  return (
    <ul className="flex flex-col gap-2">
      {CALENDARS.map(({ id, icon, hint }) => (
        <li key={id}>
          <a
            href={links[id]}
            // Apple's address opens the calendar app, not a page.
            {...(id === 'apple'
              ? {}
              : { target: '_blank', rel: 'noopener noreferrer' })}
            className="border-border-strong text-text hover:bg-surface-hover focus-ring rounded-button flex min-h-12 items-center gap-3 border px-3 py-2"
          >
            <Icon icon={icon} size="md" aria-hidden="true" />
            <span className="flex flex-1 flex-col">
              <span className="text-body-m">
                {t(`agenda.shareDialog.calendars.${id}`)}
              </span>
              {hint ? (
                <span className="text-body-s text-text-weak">{t(hint)}</span>
              ) : null}
            </span>
            <Icon icon="arrow-right-up" size="sm" aria-hidden="true" />
          </a>
        </li>
      ))}
    </ul>
  );
}

/** When the link was last opened, by a calendar or a person: all we know. */
function LastRead({ feed }: { feed: AgendaFeed }) {
  const { t } = useTranslation('app');
  const { dateFnsLocale } = useLocale();
  return (
    <p className="text-body-m text-text-weak">
      {feed.last_read_at
        ? t('agenda.shareDialog.lastRead', {
            distance: formatDistanceToNow(new Date(feed.last_read_at), {
              addSuffix: true,
              locale: dateFnsLocale,
            }),
          })
        : t('agenda.shareDialog.neverRead')}{' '}
      {t('agenda.shareDialog.delay')}
    </p>
  );
}

/**
 * The agenda outside TalkUp: one private link, to follow from one's own
 * calendar or to send to someone (pistes agenda-lien-calendrier, B). Nothing
 * is shared until the link is created, and what it shows is said first.
 */
export default function AgendaShareDialog({
  onClose,
}: {
  onClose: () => void;
}) {
  const { t } = useTranslation('app');
  return (
    <ShareDialog
      title={t('agenda.shareDialog.title')}
      isLocked={useIsAgendaFeedChanging()}
      onClose={onClose}
    >
      {(onSwitch) => <DialogBody onSwitch={onSwitch} />}
    </ShareDialog>
  );
}

function DialogBody({ onSwitch }: { onSwitch: () => void }) {
  const { t } = useTranslation('app');
  const { query, create, remove } = useAgendaFeed();

  return (
    <ShareLinkState
      query={query}
      tokenOf={(feed) => feed.token}
      onSwitch={onSwitch}
    >
      {(feed) => {
        if (!feed) {
          return (
            <>
              <p className="text-body-m text-text-weak">
                {t('agenda.shareDialog.intro')}
              </p>
              <Visibility />
              <CreateLink create={create} onSwitch={onSwitch} />
            </>
          );
        }
        const links = calendarLinks(feed.token);
        return (
          <>
            <div className="flex flex-col gap-2">
              <h3 className="text-body-m text-text font-semibold">
                {t('agenda.shareDialog.addTitle')}
              </h3>
              <CalendarList links={links} />
            </div>
            <LastRead feed={feed} />
            <CopyLink
              key={feed.token}
              url={links.feed}
              label={t('agenda.shareDialog.linkLabel')}
              help={t('agenda.shareDialog.linkHelp')}
            />
            <Visibility />
            <div className="border-border border-t pt-4">
              <LinkActions
                // Another link: the question asked about the last one is over.
                key={feed.token}
                actions={[
                  {
                    id: 'change',
                    label: t('agenda.shareDialog.change'),
                    question: t('agenda.shareDialog.changeConfirm'),
                  },
                  {
                    id: 'stop',
                    label: t('sharing.stop'),
                    question: t('agenda.shareDialog.stopConfirm'),
                    isDanger: true,
                  },
                ]}
                onConfirm={(action) => {
                  if (action === 'change') return create.mutateAsync(true);
                  // A change that failed before is not the news once sharing
                  // stops.
                  create.reset();
                  return remove.mutateAsync();
                }}
                onDone={onSwitch}
              />
            </div>
          </>
        );
      }}
    </ShareLinkState>
  );
}
