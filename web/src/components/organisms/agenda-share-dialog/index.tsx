import { Button } from '@/components/atoms/button';
import { Icon } from '@/components/atoms/icon';
import type { IconName } from '@/components/atoms/icon/icon-map';
import {
  useAgendaFeed,
  useIsAgendaFeedChanging,
} from '@/hooks/calendar/useAgendaFeed';
import { useLocale } from '@/hooks/i18n/useLocale';
import { useModalFocus } from '@/hooks/ui/useModalFocus';
import type { AgendaFeed } from '@/services/agenda/types';
import { type CalendarLinks, calendarLinks } from '@/utils/calendar-links';
import { formatDistanceToNow } from 'date-fns/formatDistanceToNow';
import type { ParseKeys } from 'i18next';
import { type RefObject, useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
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

function CopyLink({ url }: { url: string }) {
  const { t } = useTranslation('app');
  const labelId = useId();
  const [state, setState] = useState<'idle' | 'copied' | 'failed'>('idle');

  const copy = async () => {
    // Emptied first, so that a second copy is announced again.
    setState('idle');
    try {
      await navigator.clipboard.writeText(url);
      setState('copied');
    } catch {
      setState('failed');
    }
  };

  return (
    <div className="flex flex-col gap-1">
      <label
        id={labelId}
        htmlFor={`${labelId}-url`}
        className="text-body-m font-semibold"
      >
        {t('agenda.shareDialog.linkLabel')}
      </label>
      <div className="flex gap-2">
        <input
          id={`${labelId}-url`}
          readOnly
          value={url}
          onFocus={(event) => event.target.select()}
          className="border-border-input text-body-m text-text-weak focus-ring rounded-button h-10 min-w-0 flex-1 truncate border bg-transparent px-3"
        />
        <Button
          variant="outlined"
          color="neutral"
          onClick={() => void copy()}
          className="shrink-0"
        >
          <Icon
            icon={state === 'copied' ? 'check' : 'copy'}
            size="sm"
            aria-hidden="true"
          />
          {t('agenda.shareDialog.copy')}
        </Button>
      </div>
      <p className="text-body-s text-text" role="status">
        {state === 'idle' ? null : t(`agenda.shareDialog.${state}`)}
      </p>
      {/* Stays once copied: that is when the link can go astray. */}
      <p className="text-body-s text-text-weak">
        {t('agenda.shareDialog.linkHelp')}
      </p>
    </div>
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

type Pending = 'change' | 'stop';

/** Changing or deleting the link cuts off whoever follows it: asked twice. */
function LinkActions({
  onConfirm,
  onDone,
}: {
  onConfirm: (action: Pending) => Promise<unknown>;
  /** The buttons are gone: the focus needs a new place. */
  onDone: () => void;
}) {
  const { t } = useTranslation('app');
  const [asked, setAsked] = useState<Pending | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const [hasFailed, setHasFailed] = useState(false);
  const confirmRef = useRef<HTMLButtonElement>(null);

  // Disabled while it ran, the button lost the focus.
  useEffect(() => {
    if (hasFailed) confirmRef.current?.focus();
  }, [hasFailed]);

  const leave = () => {
    setAsked(null);
    setHasFailed(false);
    onDone();
  };

  const confirm = async (action: Pending) => {
    setIsBusy(true);
    setHasFailed(false);
    try {
      await onConfirm(action);
      leave();
    } catch {
      setHasFailed(true);
    }
    setIsBusy(false);
  };

  if (!asked) {
    return (
      <div className="-ml-4 flex flex-wrap gap-2">
        {(['change', 'stop'] as const).map((action) => (
          <Button
            key={action}
            variant="text"
            color="neutral"
            onClick={() => setAsked(action)}
          >
            {t(`agenda.shareDialog.${action}`)}
          </Button>
        ))}
      </div>
    );
  }

  return (
    <div role="group" className="flex flex-col gap-3">
      <p className="text-body-m text-text" role="alert">
        {t(
          hasFailed
            ? 'agenda.shareDialog.error'
            : `agenda.shareDialog.${asked}Confirm`,
        )}
      </p>
      <div className="flex flex-wrap gap-2">
        <Button
          // The question took the place of the button that asked it.
          // eslint-disable-next-line jsx-a11y/no-autofocus
          autoFocus
          variant="outlined"
          color="neutral"
          disabled={isBusy}
          onClick={leave}
        >
          {t('agenda.shareDialog.keep')}
        </Button>
        <Button
          ref={confirmRef}
          color={asked === 'stop' ? 'error' : 'accent'}
          loading={isBusy}
          onClick={() => void confirm(asked)}
        >
          {t(`agenda.shareDialog.${asked}`)}
        </Button>
      </div>
    </div>
  );
}

/**
 * The agenda in the calendar the person already uses: one private link, for them
 * alone (pistes agenda-lien-calendrier, B). Whoever has it reads the whole
 * agenda, so nothing exists until it is created, and what it shows is said first.
 */
export default function AgendaShareDialog({
  onClose,
}: {
  onClose: () => void;
}) {
  const { t } = useTranslation('app');
  const titleId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  // Closed while the link changes, the dialog could not say that it failed.
  const isChanging = useIsAgendaFeedChanging();
  const close = () => {
    if (!isChanging) onClose();
  };
  useModalFocus(dialogRef, closeRef, close);

  return createPortal(
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
      <div
        aria-hidden="true"
        className="bg-scrim/60 absolute inset-0"
        onClick={close}
      />
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="bg-background border-border rounded-card relative flex max-h-full w-full max-w-lg flex-col gap-4 overflow-y-auto border p-6 shadow-xl"
      >
        <div className="flex items-start justify-between gap-4">
          <h2
            ref={titleRef}
            id={titleId}
            tabIndex={-1}
            className="text-h5 text-text focus:outline-none"
          >
            {t('agenda.shareDialog.title')}
          </h2>
          <CloseButton
            buttonRef={closeRef}
            isDisabled={isChanging}
            onClose={close}
          />
        </div>
        <DialogBody onSwitch={() => titleRef.current?.focus()} />
      </div>
    </div>,
    document.body,
  );
}

function CloseButton({
  buttonRef,
  isDisabled,
  onClose,
}: {
  buttonRef: RefObject<HTMLButtonElement | null>;
  isDisabled: boolean;
  onClose: () => void;
}) {
  const { t } = useTranslation('app');
  return (
    <Button
      ref={buttonRef}
      variant="text"
      color="neutral"
      squared
      disabled={isDisabled}
      aria-label={t('agenda.shareDialog.close')}
      onClick={onClose}
      className="-mt-2 -mr-2 shrink-0"
    >
      <Icon icon="times" size="sm" aria-hidden="true" />
    </Button>
  );
}

/** `onSwitch`: the content changed under the button that was pressed. */
function DialogBody({ onSwitch }: { onSwitch: () => void }) {
  const { t } = useTranslation('app');
  const { query, create, remove } = useAgendaFeed();
  const feed = query.data;

  // Also when a change was done but its answer lost: the new read shows it.
  const shown = feed && feed.token;
  const previous = useRef(shown);
  useEffect(() => {
    if (previous.current !== undefined && previous.current !== shown) {
      onSwitch();
    }
    previous.current = shown;
  }, [shown, onSwitch]);

  if (query.isPending) {
    return (
      <p className="text-body-m text-text-weak" role="status">
        {t('agenda.shareDialog.loading')}
      </p>
    );
  }

  if (feed === undefined) {
    return (
      <>
        <p className="text-body-m text-text" role="alert">
          {t('agenda.shareDialog.error')}
        </p>
        <Button
          variant="outlined"
          color="neutral"
          className="self-start"
          onClick={() => {
            onSwitch();
            void query.refetch();
          }}
        >
          {t('agenda.shareDialog.retry')}
        </Button>
      </>
    );
  }

  if (feed === null) {
    return (
      <>
        <p className="text-body-m text-text-weak">
          {t('agenda.shareDialog.intro')}
        </p>
        <Visibility />
        {create.isError ? (
          <p className="text-body-m text-error" role="alert">
            {t('agenda.shareDialog.error')}
          </p>
        ) : null}
        <Button
          color="accent"
          className="self-start"
          loading={create.isPending}
          onClick={() => create.mutate(false, { onSettled: onSwitch })}
        >
          {t('agenda.shareDialog.create')}
        </Button>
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
      <CopyLink key={feed.token} url={links.feed} />
      <Visibility />
      <div className="border-border border-t pt-4">
        <LinkActions
          // Another link: the question asked about the last one is over.
          key={feed.token}
          onConfirm={(action) => {
            if (action === 'change') return create.mutateAsync(true);
            // A change that failed before is not the news once the link is gone.
            create.reset();
            return remove.mutateAsync();
          }}
          onDone={onSwitch}
        />
      </div>
    </>
  );
}
