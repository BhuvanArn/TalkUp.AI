import { Button } from '@/components/atoms/button';
import { Icon } from '@/components/atoms/icon';
import { useLocale } from '@/hooks/i18n/useLocale';
import {
  useClearTaliHistory,
  useDeleteTaliConversation,
  useTaliConversations,
} from '@/services/tali/hooks';
import type { TaliConversationSummary } from '@/services/tali/types';
import { formatHistoryWhen, groupConversations } from '@/utils/taliHistory';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

interface TaliConversationListProps {
  /** The conversation on screen before the history opened: highlighted */
  currentId: string | null;
  /** The conversation Tali is answering in, if any */
  streamingId: string | null;
  /** Opens a conversation */
  onOpen: (conversationId: string) => void;
  /** Stops the answer being written */
  onStop: () => void;
  /** Starts a new conversation (from the empty state) */
  onNew: () => void;
  /** A conversation, or all of them, were deleted */
  onDeleted: (conversationId: string | 'all') => void;
}

/** A confirmation inside the list: Escape cancels it, not the panel. */
const Confirm = ({
  title,
  body,
  children,
  onCancel,
}: {
  title: string;
  body: string;
  children: React.ReactNode;
  onCancel: () => void;
}) => {
  const { t } = useTranslation('common');
  const cancelRef = useRef<HTMLButtonElement>(null);
  // Cancel has the focus: Enter on a confirmation never deletes by mistake.
  useEffect(() => cancelRef.current?.focus(), []);
  return (
    // eslint-disable-next-line jsx-a11y/no-static-element-interactions -- Escape cancels the confirmation; its buttons keep their own keyboard behaviour.
    <div
      role="group"
      aria-label={title}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.stopPropagation();
          onCancel();
        }
      }}
      className="my-1 rounded-button border border-error-weak bg-error-weaker p-3"
    >
      <p className="text-body-m text-text">{title}</p>
      <p className="mt-0.5 text-body-s text-text-weaker">{body}</p>
      <div className="mt-3 flex flex-wrap justify-end gap-2">
        <Button
          ref={cancelRef}
          type="button"
          variant="outlined"
          color="neutral"
          size="sm"
          onClick={onCancel}
        >
          {t('actions.cancel')}
        </Button>
        {children}
      </div>
    </div>
  );
};

/**
 * TaliConversationList
 *
 * Tali's history (the screen of piste A, reached from « Tout l'historique »
 * in piste C of `tali-historique`): conversations by date, the most recent
 * first, the open one highlighted. Each one can be deleted after a
 * confirmation in its row; the whole history, after a confirmation at the
 * bottom, which also says how long Tali keeps a conversation. A conversation
 * Tali is still answering in says so, with Stop, and cannot be deleted until
 * the answer ends (the server would refuse it).
 *
 * @example
 * <TaliConversationList currentId={id} streamingId={null} onOpen={open} … />
 */
export const TaliConversationList = ({
  currentId,
  streamingId,
  onOpen,
  onStop,
  onNew,
  onDeleted,
}: TaliConversationListProps) => {
  const { t } = useTranslation(['app', 'common']);
  const { intlLocale } = useLocale();
  const list = useTaliConversations({ enabled: true });
  const [confirming, setConfirming] = useState<string | 'all' | null>(null);
  const [failed, setFailed] = useState(false);
  const deleteButtons = useRef(new Map<string, HTMLButtonElement>());
  const openButtons = useRef(new Map<string, HTMLButtonElement>());
  const clearButton = useRef<HTMLButtonElement>(null);
  const emptyAction = useRef<HTMLButtonElement>(null);

  // The confirmation that had the focus is gone: the focus goes to the next
  // conversation (the previous one for the last), or to the empty history.
  // Never to the page, where Escape would no longer close Tali.
  const afterDelete = (id: string | 'all', next?: string) => {
    setConfirming(null);
    setFailed(false);
    onDeleted(id);
    requestAnimationFrame(() =>
      ((next && openButtons.current.get(next)) || emptyAction.current)?.focus(),
    );
  };

  const neighbourOf = (id: string) => {
    const ids = (list.data ?? []).map((c) => c.conversationId);
    const i = ids.indexOf(id);
    return ids[i + 1] ?? ids[i - 1];
  };

  const removeOne = useDeleteTaliConversation();
  const removeAll = useClearTaliHistory();
  const onError = () => setFailed(true);

  const cancel = (id: string | 'all') => {
    setConfirming(null);
    // Back to the button that asked, rather than the top of the panel.
    requestAnimationFrame(() =>
      (id === 'all'
        ? clearButton.current
        : deleteButtons.current.get(id)
      )?.focus(),
    );
  };

  const now = new Date();

  const row = (c: TaliConversationSummary) => {
    const live = c.conversationId === streamingId;
    const title = c.title ?? '';
    return (
      <li key={c.conversationId}>
        <div
          className={`group flex min-h-12 items-start gap-2 rounded-button py-1.5 pr-1 pl-2 hover:bg-surface-sidebar-hover ${
            c.conversationId === currentId ? 'bg-accent-weaker' : ''
          }`}
        >
          <button
            ref={(node) => {
              if (node) openButtons.current.set(c.conversationId, node);
              else openButtons.current.delete(c.conversationId);
            }}
            type="button"
            onClick={() => onOpen(c.conversationId)}
            aria-current={c.conversationId === currentId ? 'true' : undefined}
            className="focus-ring flex min-w-0 flex-1 cursor-pointer flex-col gap-0.5 rounded-button pt-0.5 text-left"
          >
            <span
              className={`line-clamp-2 text-body-m text-text ${
                c.conversationId === currentId ? 'font-semibold' : ''
              }`}
            >
              {title}
            </span>
            <span className="text-body-s text-text-weaker">
              {live
                ? t('chat.history.answering')
                : formatHistoryWhen(c.lastActivityAt, now, intlLocale)}
            </span>
          </button>
          {live && (
            <Button
              type="button"
              variant="outlined"
              color="neutral"
              size="xs"
              onClick={onStop}
              className="mt-1 shrink-0"
            >
              <Icon icon="stop" size="xs" color="inherit" />
              {t('chat.history.stop')}
            </Button>
          )}
          <Button
            ref={(node: HTMLButtonElement | null) => {
              if (node) deleteButtons.current.set(c.conversationId, node);
              else deleteButtons.current.delete(c.conversationId);
            }}
            type="button"
            variant="text"
            color="neutral"
            size="sm"
            squared
            onClick={() => setConfirming(c.conversationId)}
            aria-label={t('chat.history.delete.label', { title })}
            title={t('chat.history.delete.label', { title })}
            // Shown on hover or focus with a pointer; always on a touch screen.
            className="h-10 w-10 shrink-0 text-text-weaker pointer-fine:h-8 pointer-fine:w-8 pointer-fine:opacity-0 pointer-fine:group-hover:opacity-100 pointer-fine:focus-visible:opacity-100"
          >
            <Icon icon="delete" size="sm" color="inherit" />
          </Button>
        </div>
        {confirming === c.conversationId &&
          (live ? (
            <Confirm
              title={t('chat.history.delete.busyTitle')}
              body={t('chat.history.delete.busyBody')}
              onCancel={() => cancel(c.conversationId)}
            >
              <Button
                type="button"
                variant="outlined"
                color="neutral"
                size="sm"
                onClick={onStop}
              >
                <Icon icon="stop" size="xs" color="inherit" />
                {t('chat.history.stop')}
              </Button>
            </Confirm>
          ) : (
            <Confirm
              title={t('chat.history.delete.title', { title })}
              body={t('chat.history.delete.body')}
              onCancel={() => cancel(c.conversationId)}
            >
              <Button
                type="button"
                variant="contained"
                color="error"
                size="sm"
                loading={removeOne.isPending}
                onClick={() => {
                  const next = neighbourOf(c.conversationId);
                  removeOne.mutate(c.conversationId, {
                    onSuccess: () => afterDelete(c.conversationId, next),
                    onError,
                  });
                }}
              >
                {t('common:actions.delete')}
              </Button>
            </Confirm>
          ))}
      </li>
    );
  };

  if (list.isPending) {
    return (
      <div aria-busy="true" className="flex-1 overflow-hidden px-2 pb-2">
        <div className="px-2 pt-4 pb-1">
          <span className="block h-2.5 w-[30%] rounded bg-surface-raised" />
        </div>
        {[88, 64, 76, 58, 82].map((width) => (
          <div key={width} className="flex flex-col gap-2 px-2 py-3">
            <span
              className="block h-2.5 rounded bg-surface-raised"
              style={{ width: `${width}%` }}
            />
            <span className="block h-2.5 w-[18%] rounded bg-surface-raised" />
          </div>
        ))}
      </div>
    );
  }

  if (list.isError || !list.data?.length) {
    const error = list.isError;
    return (
      <div
        role={error ? 'alert' : undefined}
        className="flex flex-1 flex-col items-start justify-center gap-2 p-6"
      >
        {error ? (
          <Icon
            icon="warning"
            size="lg"
            color="inherit"
            className="text-error"
          />
        ) : (
          <svg
            width="88"
            height="64"
            viewBox="0 0 88 64"
            aria-hidden="true"
            className="mb-1"
          >
            <rect
              x="18"
              y="4"
              width="62"
              height="36"
              rx="8"
              className="fill-surface-raised stroke-border-strong"
              strokeWidth="1.5"
            />
            <rect
              x="6"
              y="20"
              width="62"
              height="36"
              rx="8"
              className="fill-background stroke-border-strong"
              strokeWidth="1.5"
            />
            <path
              d="M18 33h30M18 43h18"
              className="stroke-border-strong"
              strokeWidth="3"
              strokeLinecap="round"
            />
            <circle cx="58" cy="44" r="5" className="fill-accent" />
          </svg>
        )}
        <h3 className="font-display text-body-l font-semibold text-text">
          {t(error ? 'chat.history.error.title' : 'chat.history.empty.title')}
        </h3>
        <p className="max-w-[32ch] text-body-m text-text-weaker">
          {t(error ? 'chat.history.error.body' : 'chat.history.empty.body')}
        </p>
        <Button
          type="button"
          variant={error ? 'outlined' : 'contained'}
          color={error ? 'neutral' : 'accent'}
          size="sm"
          ref={emptyAction}
          onClick={error ? () => list.refetch() : onNew}
          className="mt-2"
        >
          {error && <Icon icon="retry" size="sm" color="inherit" />}
          {error ? t('common:actions.retry') : t('chat.history.empty.action')}
        </Button>
      </div>
    );
  }

  return (
    <>
      <div className="flex-1 overflow-y-auto px-2 pb-2">
        {groupConversations(list.data, now).map(({ group, items }) => (
          <section key={group} aria-labelledby={`tali-history-${group}`}>
            <h3
              id={`tali-history-${group}`}
              className="px-2 pt-4 pb-1 text-body-s font-semibold text-text-weaker"
            >
              {t(`chat.history.groups.${group}`)}
            </h3>
            <ul>{items.map(row)}</ul>
          </section>
        ))}
        {list.hasNextPage && (
          <Button
            type="button"
            variant="text"
            color="neutral"
            size="sm"
            loading={list.isFetchingNextPage}
            onClick={() => list.fetchNextPage()}
            className="mt-2 ml-1"
          >
            {t('chat.history.more')}
          </Button>
        )}
      </div>
      <div className="flex shrink-0 flex-col gap-1 border-t border-border px-4 pt-3 pb-4">
        {failed && (
          <p role="alert" className="text-body-s text-error">
            {t('chat.history.delete.error')}
          </p>
        )}
        {confirming === 'all' ? (
          <Confirm
            title={t('chat.history.clear.title')}
            body={
              // An answer being written is not kept once its conversation is
              // gone (§6 of tali-agent.md): say so, rather than let it vanish.
              streamingId
                ? `${t('chat.history.clear.body')} ${t('chat.history.clear.bodyBusy')}`
                : t('chat.history.clear.body')
            }
            onCancel={() => cancel('all')}
          >
            <Button
              type="button"
              variant="contained"
              color="error"
              size="sm"
              loading={removeAll.isPending}
              onClick={() =>
                removeAll.mutate(undefined, {
                  onSuccess: () => afterDelete('all'),
                  onError,
                })
              }
            >
              {t('chat.history.clear.confirm')}
            </Button>
          </Confirm>
        ) : (
          <>
            <button
              ref={clearButton}
              type="button"
              onClick={() => setConfirming('all')}
              className="focus-ring inline-flex min-h-6 cursor-pointer items-center gap-1.5 self-start rounded-button text-body-s font-semibold text-error hover:underline"
            >
              <Icon icon="delete" size="sm" color="inherit" />
              {t('chat.history.clear.action')}
            </button>
            <p className="text-body-s text-text-weaker">
              {t('chat.history.retention')}
            </p>
          </>
        )}
      </div>
    </>
  );
};
