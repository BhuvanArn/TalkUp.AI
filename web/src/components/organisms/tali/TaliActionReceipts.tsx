import { Button } from '@/components/atoms/button';
import { Icon } from '@/components/atoms/icon';
import type { IconName } from '@/components/atoms/icon/icon-map';
import { useLocale } from '@/hooks/i18n/useLocale';
import { useTaliActions } from '@/hooks/tali/useTaliActions';
import { useMediaQuery } from '@/hooks/ui/useMediaQuery';
import {
  type TaliActionGroup,
  canUndoTaliAction,
  groupTaliActions,
  taliTargetKey,
} from '@/services/tali/actions';
import { taliActionErrorKey } from '@/services/tali/errors';
import type { TaliAction } from '@/services/tali/types';
import { useCalendarStore } from '@/stores/useCalendarStore';
import useTaliChangesStore from '@/stores/useTaliChangesStore';
import useTaliStore, { TALI_BESIDE_PAGE_QUERY } from '@/stores/useTaliStore';
import { useRouter } from '@tanstack/react-router';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import {
  TALI_ACTION_KEYS,
  taliActionDetail,
  taliActionTitle,
  taliPendingUntil,
} from './taliActionText';

interface TaliActionReceiptsProps {
  /** The answer's actions, oldest first */
  actions: TaliAction[];
  /** The conversation on screen, whose cache the receipts update */
  conversationId: string | null;
}

/** The look of each state: its icon, and the colour of its title. */
const LOOK: Record<
  TaliAction['status'],
  { icon: IconName; titleClass: string; iconClass: string }
> = {
  done: {
    icon: 'check',
    titleClass: 'text-success',
    iconClass: 'text-success',
  },
  pending: {
    icon: 'arrow-right',
    titleClass: 'text-text',
    iconClass: 'text-accent',
  },
  failed: {
    icon: 'warning',
    titleClass: 'text-error',
    iconClass: 'text-error',
  },
  cancelled: {
    icon: 'times',
    titleClass: 'text-text-weak',
    iconClass: 'text-text-weaker',
  },
  expired: {
    icon: 'clock',
    titleClass: 'text-text-weak',
    iconClass: 'text-text-weaker',
  },
  undone: {
    icon: 'undo',
    titleClass: 'text-text-weak',
    iconClass: 'text-text-weaker',
  },
};

const isCreation = (a: TaliAction) =>
  a.type === 'note.create' || a.type === 'agenda.create_event';

/**
 * TaliActionReceipts
 *
 * The receipts of what an answer changed (G2, piste A of `tali-recus`, with
 * one card per object from piste C): under the answer, one card per object,
 * a row per change with its own buttons. Done: « ✓ » in green, Undo for 24 h.
 * Pending: Confirm and Cancel (and Edit for an event), until when it waits.
 * Cancelled, expired, failed and undone say so in words, without buttons.
 * « Voir » shows the object: beside Tali on a desktop; on a phone it closes
 * Tali and keeps the object bordered on that page.
 *
 * @example
 * <TaliActionReceipts actions={answer.actions} conversationId={id} />
 */
export const TaliActionReceipts = ({
  actions,
  conversationId,
}: TaliActionReceiptsProps) => {
  const { t } = useTranslation('app');
  const { intlLocale } = useLocale();
  const router = useRouter();
  const beside = useMediaQuery(TALI_BESIDE_PAGE_QUERY);
  const { run, edit, busy, errors } = useTaliActions(conversationId);
  const rows = useRef(new Map<string, HTMLElement>());
  const now = new Date();

  // The buttons of a row go once it is decided: the focus goes to its title,
  // which says what happened, rather than to the page. Once the receipt the
  // server answered is on screen (a creation done moves to its object's card).
  const [refocus, setRefocus] = useState<TaliAction | null>(null);
  useEffect(() => {
    if (!refocus) return;
    const current = actions.find((a) => a.actionId === refocus.actionId);
    if (current === refocus) return;
    if (current) {
      rows.current.get(current.actionId)?.focus({ preventScroll: true });
    }
    setRefocus(null);
  }, [refocus, actions]);
  const act = async (
    action: TaliAction,
    verb: 'confirm' | 'cancel' | 'undo',
  ) => {
    // Refused without a change to the receipt (the network), the focus
    // stays on the button; a refusal that changes it (stale, expired, read
    // again) moves it to the title, as a success does.
    setRefocus(action);
    await run(action, verb);
  };

  const view = (group: TaliActionGroup) => {
    const { target } = group;
    if (!target) return;
    const last = group.actions[group.actions.length - 1];
    let path: string;
    if (target.kind === 'application') {
      path = `/applications/${target.id}/roadmap`;
    } else if (target.kind === 'note') {
      path = `/notes/${target.id}`;
    } else {
      path = '/agenda';
      // Undone, a move left the event where it was.
      const start =
        last.status === 'undone' && last.labelParams.fromStart
          ? last.labelParams.fromStart
          : last.labelParams.start;
      if (start) {
        useCalendarStore
          .getState()
          .revealEvent({ id: target.id, start: new Date(String(start)) });
      }
    }
    if (!beside && conversationId) {
      useTaliChangesStore.getState().pin({
        key: taliTargetKey(target),
        change: group.actions.some((a) => isCreation(a) && a.status === 'done')
          ? 'created'
          : 'changed',
        conversationId,
        path,
      });
      useTaliStore.getState().close();
    }
    void router.navigate({ to: path });
  };

  const viewLabel = (group: TaliActionGroup) => {
    const p = group.actions[0].labelParams;
    switch (group.target?.kind) {
      case 'application': {
        // The name it has now: the old one again once a rename is undone.
        const rename = group.actions.find(
          (a) => a.type === 'application.rename',
        );
        const r = rename?.labelParams;
        const name =
          rename?.status === 'undone'
            ? r?.from
            : rename?.status === 'done'
              ? r?.to
              : p.name || r?.from;
        return t('chat.actions.viewApplication', {
          name: String(name || p.to || p.name || p.from || ''),
        });
      }
      case 'note':
        return t('chat.actions.viewNote', { title: String(p.title ?? '') });
      default:
        return t('chat.actions.viewEvent');
    }
  };

  // Shown while the object exists: not for a creation undone, refused or
  // still to confirm (it has no object yet).
  const viewable = (group: TaliActionGroup) =>
    !!group.target &&
    !group.actions.some((a) => isCreation(a) && a.status !== 'done');

  const buttonSize = 'max-sm:h-10 max-sm:px-4';

  return (
    <ul aria-label={t('chat.actions.list')} className="flex flex-col gap-2">
      {groupTaliActions(actions).map((group) => {
        const resolved = group.actions.every(
          (a) => !['done', 'pending', 'failed'].includes(a.status),
        );
        return (
          <li
            key={group.key}
            className={`flex flex-col gap-3 rounded-card border border-border px-4 py-3 ${
              resolved ? '' : 'bg-background'
            }`}
          >
            {group.actions.map((action, index) => {
              const look = action.editedByUser
                ? LOOK.cancelled
                : LOOK[action.status];
              const what = t(
                `chat.actions.types.${TALI_ACTION_KEYS[action.type]}.what`,
              );
              const isBusy = busy === action.actionId;
              // Two proposals of one kind share their buttons' names: the
              // detail (title, day) tells them apart.
              const detailId = `tali-action-detail-${action.actionId}`;
              const error = errors[action.actionId];
              const isLast = index === group.actions.length - 1;
              const showView = isLast && viewable(group);
              const pending =
                action.status === 'pending' && !action.editedByUser;
              const undo = canUndoTaliAction(action, now.getTime());
              const isEvent =
                action.type === 'agenda.create_event' ||
                action.type === 'agenda.move_event';
              const meta = action.editedByUser
                ? null
                : pending && action.expiresAt
                  ? taliPendingUntil(t, action.expiresAt, intlLocale, now)
                  : action.status === 'cancelled'
                    ? t('chat.actions.cancelled')
                    : action.status === 'expired'
                      ? t('chat.actions.expiredMeta')
                      : action.status === 'failed'
                        ? t('chat.actions.failedMeta')
                        : action.status === 'done' && !action.stale && !undo
                          ? t('chat.actions.late')
                          : null;
              const hasButtons = pending || undo;
              return (
                <div key={action.actionId} className="flex flex-col gap-1">
                  <p
                    ref={(el) => {
                      if (el) rows.current.set(action.actionId, el);
                      else rows.current.delete(action.actionId);
                    }}
                    tabIndex={-1}
                    className={`flex items-start gap-2 text-body-m font-semibold outline-none ${look.titleClass}`}
                  >
                    <Icon
                      icon={look.icon}
                      size="sm"
                      color="inherit"
                      className={`mt-0.5 h-4 w-4 shrink-0 ${look.iconClass}`}
                    />
                    <span>{taliActionTitle(t, action)}</span>
                  </p>
                  <p
                    id={detailId}
                    className="ml-6 text-body-m break-words text-text-weak"
                  >
                    {taliActionDetail(t, action, intlLocale, now)}
                  </p>
                  {meta && (
                    <p className="ml-6 text-body-s text-text-weaker">{meta}</p>
                  )}
                  {action.stale && (
                    <p className="ml-6 flex items-start gap-1.5 text-body-s text-warning">
                      <Icon
                        icon="warning"
                        size="sm"
                        color="inherit"
                        className="mt-0.5 h-3.5 w-3.5 shrink-0"
                      />
                      <span>{t('chat.actions.stale')}</span>
                    </p>
                  )}
                  {error && (
                    <p role="alert" className="ml-6 text-body-s text-error">
                      {t(taliActionErrorKey(error))}
                    </p>
                  )}
                  {(hasButtons || showView) && (
                    <div className="mt-2 ml-6 flex flex-wrap items-center gap-x-4 gap-y-2">
                      {showView && (
                        <button
                          type="button"
                          onClick={() => view(group)}
                          aria-describedby={detailId}
                          aria-label={viewLabel(group)}
                          className="focus-ring -mx-1 min-h-7 cursor-pointer rounded-button px-1 text-body-m font-semibold text-text-link hover:underline max-sm:min-h-10"
                        >
                          {t('chat.actions.view')}
                        </button>
                      )}
                      {pending && (
                        <span className="flex flex-wrap gap-2">
                          <Button
                            type="button"
                            color="accent"
                            size="sm"
                            className={buttonSize}
                            loading={isBusy}
                            disabled={!!busy && !isBusy}
                            onClick={() => act(action, 'confirm')}
                            aria-describedby={detailId}
                            aria-label={t('chat.actions.confirmLabel', {
                              what,
                            })}
                          >
                            {t('chat.actions.confirm')}
                          </Button>
                          {isEvent && (
                            <Button
                              type="button"
                              variant="outlined"
                              color="neutral"
                              size="sm"
                              className={buttonSize}
                              disabled={!!busy}
                              onClick={() => edit(action)}
                              aria-describedby={detailId}
                              aria-label={t(
                                action.type === 'agenda.create_event'
                                  ? 'chat.actions.types.agendaCreateEvent.editLabel'
                                  : 'chat.actions.types.agendaMoveEvent.editLabel',
                              )}
                            >
                              {t('chat.actions.edit')}
                            </Button>
                          )}
                          <Button
                            type="button"
                            variant="outlined"
                            color="neutral"
                            size="sm"
                            className={buttonSize}
                            disabled={!!busy}
                            onClick={() => act(action, 'cancel')}
                            aria-describedby={detailId}
                            aria-label={t('chat.actions.cancelLabel', { what })}
                          >
                            {t('chat.actions.cancel')}
                          </Button>
                        </span>
                      )}
                      {undo && (
                        <Button
                          type="button"
                          variant="outlined"
                          color="neutral"
                          size="sm"
                          className={buttonSize}
                          loading={isBusy}
                          disabled={!!busy && !isBusy}
                          onClick={() => act(action, 'undo')}
                          aria-describedby={detailId}
                          aria-label={t('chat.actions.undoLabel', { what })}
                        >
                          <Icon icon="undo" size="sm" color="inherit" />
                          {t('chat.actions.undo')}
                        </Button>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </li>
        );
      })}
    </ul>
  );
};
