import { Button } from '@/components/atoms/button';
import { Icon } from '@/components/atoms/icon';
import { useModalFocus } from '@/hooks/ui/useModalFocus';
import type { UseQueryResult } from '@tanstack/react-query';
import {
  type ReactNode,
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';

/** The parts common to the dialogs that share something by a private link. */

export interface ShareDialogProps {
  title: string;
  /** Closed while the link changes, the dialog could not say it failed. */
  isLocked: boolean;
  onClose: () => void;
  /** `onSwitch`: the content changed under the button that was pressed. */
  children: (onSwitch: () => void) => ReactNode;
}

export function ShareDialog({
  title,
  isLocked,
  onClose,
  children,
}: ShareDialogProps) {
  const { t } = useTranslation('app');
  const titleId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const close = () => {
    if (!isLocked) onClose();
  };
  useModalFocus(dialogRef, closeRef, close);
  const focusTitle = useCallback(() => titleRef.current?.focus(), []);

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
            {title}
          </h2>
          <Button
            ref={closeRef}
            variant="text"
            color="neutral"
            squared
            disabled={isLocked}
            aria-label={t('sharing.close')}
            onClick={close}
            className="-mt-2 -mr-2 shrink-0"
          >
            <Icon icon="times" size="sm" aria-hidden="true" />
          </Button>
        </div>
        {children(focusTitle)}
      </div>
    </div>,
    document.body,
  );
}

export interface ShareLinkStateProps<T> {
  query: UseQueryResult<T | null>;
  /** What tells one link from another. */
  tokenOf: (link: T) => string;
  onSwitch: () => void;
  children: (link: T | null) => ReactNode;
}

/** Shows the link, or that there is none, once that is known. */
export function ShareLinkState<T>({
  query,
  tokenOf,
  onSwitch,
  children,
}: ShareLinkStateProps<T>) {
  const { t } = useTranslation('app');
  const link = query.data;

  // Also when a change was done but its answer lost: the new read shows it.
  const shown = link ? tokenOf(link) : link;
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
        {t('sharing.loading')}
      </p>
    );
  }

  if (link === undefined) {
    return (
      <>
        <p className="text-body-m text-text" role="alert">
          {t('sharing.error')}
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
          {t('sharing.retry')}
        </Button>
      </>
    );
  }

  return children(link);
}

export interface CreateLinkProps {
  create: {
    isError: boolean;
    isPending: boolean;
    mutate: (replace: boolean, options: { onSettled: () => void }) => void;
  };
  onSwitch: () => void;
}

export function CreateLink({ create, onSwitch }: CreateLinkProps) {
  const { t } = useTranslation('app');
  return (
    <>
      {create.isError ? (
        <p className="text-body-m text-error" role="alert">
          {t('sharing.error')}
        </p>
      ) : null}
      <Button
        color="accent"
        className="self-start"
        loading={create.isPending}
        onClick={() => create.mutate(false, { onSettled: onSwitch })}
      >
        {t('sharing.create')}
      </Button>
    </>
  );
}

export interface CopyLinkProps {
  url: string;
  label: string;
  /** Who can open the link. */
  help: string;
}

export function CopyLink({ url, label, help }: CopyLinkProps) {
  const { t } = useTranslation('app');
  const id = useId();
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
      <label htmlFor={id} className="text-body-m font-semibold">
        {label}
      </label>
      <div className="flex gap-2">
        <input
          id={id}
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
          {t('sharing.copy')}
        </Button>
      </div>
      <p className="text-body-s text-text" role="status">
        {state === 'idle' ? null : t(`sharing.${state}`)}
      </p>
      {/* Stays once copied: that is when the link can go astray. */}
      <p className="text-body-s text-text-weak">{help}</p>
    </div>
  );
}

/** Something that cuts off whoever uses the link: asked twice. */
export interface LinkAction<Id extends string> {
  id: Id;
  label: string;
  question: string;
  isDanger?: boolean;
}

export interface LinkActionsProps<Id extends string> {
  actions: LinkAction<Id>[];
  onConfirm: (id: Id) => Promise<unknown>;
  /** The buttons are gone: the focus needs a new place. */
  onDone: () => void;
}

export function LinkActions<Id extends string>({
  actions,
  onConfirm,
  onDone,
}: LinkActionsProps<Id>) {
  const { t } = useTranslation('app');
  const [askedId, setAskedId] = useState<Id | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const [hasFailed, setHasFailed] = useState(false);
  const confirmRef = useRef<HTMLButtonElement>(null);
  const asked = actions.find(({ id }) => id === askedId);

  // Disabled while it ran, the button lost the focus.
  useEffect(() => {
    if (hasFailed) confirmRef.current?.focus();
  }, [hasFailed]);

  const leave = () => {
    setAskedId(null);
    setHasFailed(false);
    onDone();
  };

  const confirm = async (id: Id) => {
    setIsBusy(true);
    setHasFailed(false);
    try {
      await onConfirm(id);
      leave();
    } catch {
      setHasFailed(true);
    }
    setIsBusy(false);
  };

  if (!asked) {
    return (
      <div className="-ml-4 flex flex-wrap gap-2">
        {actions.map(({ id, label }) => (
          <Button
            key={id}
            variant="text"
            color="neutral"
            onClick={() => setAskedId(id)}
          >
            {label}
          </Button>
        ))}
      </div>
    );
  }

  return (
    <div role="group" className="flex flex-col gap-3">
      <p className="text-body-m text-text" role="alert">
        {hasFailed ? t('sharing.error') : asked.question}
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
          {t('sharing.keep')}
        </Button>
        <Button
          ref={confirmRef}
          color={asked.isDanger ? 'error' : 'accent'}
          loading={isBusy}
          onClick={() => void confirm(asked.id)}
        >
          {asked.label}
        </Button>
      </div>
    </div>
  );
}
