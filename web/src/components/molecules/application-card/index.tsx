import { iconMap } from '@/components/atoms/icon/icon-map';
import { ApplicationIdentity } from '@/components/molecules/application-identity';
import { ConfirmModal } from '@/components/molecules/confirm-modal';
import { DateField } from '@/components/molecules/date-field';
import {
  TaliChangedTag,
  useTaliChangedMark,
} from '@/components/molecules/tali-changed-tag';
import { useLocale } from '@/hooks/i18n/useLocale';
import type {
  Application,
  ApplicationStatus,
} from '@/services/applications/types';
import { applicationName } from '@/utils/applicationName';
import { dateInputToIso, isoToDateInput } from '@/utils/date-input';
import { useDraggable } from '@dnd-kit/core';
import type { DraggableSyntheticListeners } from '@dnd-kit/core';
import { formatDistanceToNow } from 'date-fns/formatDistanceToNow';
import type { ParseKeys } from 'i18next';
import { useEffect, useRef, useState } from 'react';
import type { ReactNode, SyntheticEvent } from 'react';
import { useTranslation } from 'react-i18next';

import { InterviewDateLine } from './interview-date-line';

/** `app` translation keys of the status labels, in board order. */
export const STATUS_LABEL_KEYS: Record<ApplicationStatus, ParseKeys<'app'>> = {
  sent: 'applications.status.sent',
  interview: 'applications.status.interview',
  accepted: 'applications.status.accepted',
  rejected: 'applications.status.rejected',
};

/**
 * Status mark of an application: a small dot in the sidebar, the board
 * columns, the table and the selector, while the word stays in the text
 * colour. `sent` has its own token so the organization view, which remaps
 * `accent` to emerald, does not paint it the same green as `accepted`.
 */
export const STATUS_DOT_CLASS: Record<ApplicationStatus, string> = {
  sent: 'bg-status-sent',
  interview: 'bg-warning',
  accepted: 'bg-success',
  rejected: 'bg-error',
};

/** Same glyph vocabulary as the kanban column headers, so a status reads the
 * same in the menu as on the board. */
const STATUS_ICONS: Record<
  ApplicationStatus,
  (typeof iconMap)[keyof typeof iconMap]
> = {
  sent: iconMap.send,
  interview: iconMap.schedule,
  accepted: iconMap['check-circle'],
  rejected: iconMap.times,
};

const CalendarIcon = iconMap.schedule;
const SentIcon = iconMap.send;
const DragIcon = iconMap['drag-handle'];
const ChevronIcon = iconMap['caret-down'];
const TrashIcon = iconMap.delete;

/** Parts of the card that keep their own press: the menu (its trigger, items
 * and date field), the calendars, the date button and the roadmap link. The
 * delete modal is handled apart: the card does not drag while it is open. */
const OWN_PRESS_SELECTOR =
  'button, a, input, select, textarea, label, [role="menu"], [role="dialog"]';

/** Buttons that also pick the card up: the name, which opens the application
 * on a click and drags past the threshold, and the handle. */
const DRAG_SURFACE = { 'data-drag-surface': '' };
const DRAG_SURFACE_SELECTOR = '[data-drag-surface]';

/** Id of the card's name button, so that the focus can go back to the card
 * once a dialog about it closes, whichever column it is now in. */
export const applicationCardId = (applicationId: string) =>
  `application-card-${applicationId}`;

/**
 * The whole card is the pointer drag surface (issue 284), so the sensors' press
 * listeners sit on the card and skip presses that start on a part with its own
 * press, or outside the card's DOM (a portal, whose events bubble through
 * React). Keyboard listeners pass through: dnd-kit only starts a keyboard drag
 * from the activator node (the handle).
 */
const pressFromCardBody = (
  listeners: DraggableSyntheticListeners,
): DraggableSyntheticListeners =>
  listeners &&
  Object.fromEntries(
    Object.entries(listeners).map(([name, handler]) => [
      name,
      name === 'onKeyDown'
        ? handler
        : (event: SyntheticEvent<HTMLElement>) => {
            // MouseSensor only refuses the right button: the middle and
            // back/forward buttons must not drag the card either.
            if (
              event.nativeEvent instanceof MouseEvent &&
              event.nativeEvent.button !== 0
            ) {
              return;
            }
            const card = event.currentTarget;
            const target = event.target;
            if (!(target instanceof Element) || !card.contains(target)) return;
            const own = target.closest(OWN_PRESS_SELECTOR);
            if (own && !own.matches(DRAG_SURFACE_SELECTOR)) return;
            handler(event);
          },
    ]),
  );

interface ApplicationCardProps {
  application: Application;
  /** True while a status/delete mutation for THIS card is in flight — freezes
   * menu and drag so concurrent edits can't race. */
  isPending: boolean;
  onStatusChange: (applicationId: string, status: ApplicationStatus) => void;
  onDelete: (applicationId: string) => void;
  onInterviewAtChange: (
    applicationId: string,
    interviewAt: string | null,
  ) => void;
  onOpenTraining: (applicationId: string) => void;
  /** Search text, marked in the company and role. */
  highlight?: string;
  /** Shown at the end of the roadmap link's row, where the board has its drag
   * handle: the mini track on a phone. */
  aside?: ReactNode;
  /** False where there is no column to drop it in (the phone list): no drag
   * handle, so no extra tab stop. Default true. */
  canDrag?: boolean;
}

/**
 * Kanban card for one job application. A clearly bounded header (company +
 * role) opens it. A pointer drags the whole card, header included, past a small
 * threshold so a click stays a click; the keyboard drags it from the handle at
 * the bottom. Between them sit the interview date, a button to set it, the sent
 * date and the roadmap link. The ▾ menu holds the status fallback, the
 * interview date and the deletion.
 */
export const ApplicationCard = ({
  application,
  isPending,
  onStatusChange,
  onDelete,
  onInterviewAtChange,
  onOpenTraining,
  highlight,
  aside,
  canDrag = true,
}: ApplicationCardProps) => {
  const { t } = useTranslation(['app', 'common']);
  const { dateFnsLocale } = useLocale();
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
  const menuContainerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  // Changed by Tali, while its conversation is open: accent border and words.
  const tali = useTaliChangedMark('application', application.applicationId);

  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    isDragging,
  } = useDraggable({
    id: application.applicationId,
    disabled: isPending || !canDrag,
    attributes: { roleDescription: t('applications.board.drag.role') },
  });

  const style = transform
    ? { transform: `translate(${transform.x}px, ${transform.y}px)` }
    : undefined;

  // dnd-kit swallows the click of a drop, but not the release that comes after
  // Escape has already cancelled the drag: that press was still a drag.
  const pressDraggedRef = useRef(false);
  useEffect(() => {
    if (isDragging) pressDraggedRef.current = true;
  }, [isDragging]);

  const closeMenu = () => {
    setIsMenuOpen(false);
  };

  // Close the menu on an outside press or Escape so it behaves like a real
  // popover instead of lingering until the trigger is clicked again.
  //
  // Dismiss on `pointerdown` (one event across mouse/touch/pen) and decide
  // inside-vs-outside with `composedPath()` — the full pressed-element chain,
  // captured before any re-render — guarding BOTH the trigger and the menu.
  // The trigger's own `onClick` toggles the menu, so a press on it must never
  // be treated as "outside": doing so would close on pointerdown and reopen on
  // click, and the CI-slow ordering of that toggle-vs-click race is exactly
  // what left a menuitem unclickable (issue #189). Excluding the trigger keeps
  // the toggle authoritative; excluding the menu keeps item presses from
  // dismissing the popover before their click lands.
  useEffect(() => {
    if (!isMenuOpen) return;
    const handlePointerDown = (event: PointerEvent) => {
      const path = event.composedPath();
      const trigger = triggerRef.current;
      const menu = menuContainerRef.current;
      if (
        (trigger && path.includes(trigger)) ||
        (menu && path.includes(menu))
      ) {
        return;
      }
      closeMenu();
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') closeMenu();
    };
    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isMenuOpen]);

  return (
    <div
      ref={setNodeRef}
      style={style}
      // The delete modal renders inside the card (no portal): while it is
      // open, the card neither drags nor shows its grab cursor and hover.
      {...(isDeleteModalOpen || !canDrag ? {} : pressFromCardBody(listeners))}
      onPointerDownCapture={() => {
        pressDraggedRef.current = false;
      }}
      data-testid="application-card"
      className={`bg-surface-card border-border rounded-card border p-3 transition-colors select-none [-webkit-touch-callout:none] [&_[role=menu]]:select-text [&_:is(input,textarea,[contenteditable])]:select-text ${
        isPending
          ? 'opacity-60'
          : isDeleteModalOpen
            ? ''
            : !canDrag
              ? 'hover:border-border-strong'
              : isDragging
                ? 'z-10 cursor-grabbing border-border-strong shadow-lg'
                : 'hover:border-border-strong cursor-grab active:cursor-grabbing'
      } ${tali.className}`}
    >
      {tali.change && (
        <TaliChangedTag
          kind="application"
          change={tali.change}
          className="mb-2"
        />
      )}
      <div className="flex items-start justify-between gap-2">
        {/* Bounded header: opens the application, unless the press was a drag.
            A click from the keyboard has no press (`detail` is 0). */}
        <button
          id={applicationCardId(application.applicationId)}
          type="button"
          {...DRAG_SURFACE}
          onClick={(event) => {
            if (event.detail > 0 && pressDraggedRef.current) return;
            onOpenTraining(application.applicationId);
          }}
          className={`bg-surface-raised border-border hover:border-border-strong flex min-w-6 flex-1 items-center gap-2.5 rounded-lg border p-2 text-left transition-colors focus-ring ${
            isDragging ? 'cursor-grabbing' : 'cursor-pointer'
          }`}
        >
          <ApplicationIdentity
            application={application}
            highlight={highlight}
          />
        </button>

        <div className="relative" ref={menuContainerRef}>
          <button
            ref={triggerRef}
            type="button"
            aria-label={t('applications.card.actions')}
            aria-haspopup="menu"
            aria-expanded={isMenuOpen}
            disabled={isPending}
            onClick={() => (isMenuOpen ? closeMenu() : setIsMenuOpen(true))}
            className={`text-text-weakest hover:text-text hover:bg-surface flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg transition-colors disabled:cursor-not-allowed focus-ring ${
              isMenuOpen ? 'bg-surface text-text' : ''
            }`}
          >
            <ChevronIcon
              size={16}
              aria-hidden="true"
              className={`transition-transform duration-200 ${
                isMenuOpen ? 'rotate-180' : ''
              }`}
            />
          </button>
          {isMenuOpen && (
            <div
              role="menu"
              className="bg-background border-border absolute right-0 z-20 mt-1.5 w-56 overflow-hidden rounded-xl border py-1.5 shadow-xl"
            >
              <p className="text-body-s text-text-weakest px-3 pt-1 pb-1.5 font-semibold tracking-wide uppercase">
                {t('applications.card.moveTo')}
              </p>
              {(Object.keys(STATUS_LABEL_KEYS) as ApplicationStatus[])
                .filter((status) => status !== application.status)
                .map((status) => {
                  const StatusIcon = STATUS_ICONS[status];
                  return (
                    <button
                      key={status}
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        onStatusChange(application.applicationId, status);
                        closeMenu();
                      }}
                      className="text-body-s text-text hover:bg-surface focus-visible:bg-surface flex w-full cursor-pointer items-center gap-2.5 px-3 py-1.5 text-left outline-none"
                    >
                      <StatusIcon
                        size={15}
                        aria-hidden="true"
                        className="text-text-weak shrink-0"
                      />
                      {t(STATUS_LABEL_KEYS[status])}
                    </button>
                  );
                })}

              <hr className="border-border my-1.5" />
              <div className="flex items-center gap-2.5 px-3 py-1">
                <CalendarIcon
                  size={15}
                  aria-hidden="true"
                  className="text-text-weak shrink-0"
                />
                {/* Mounted with the menu, so a date left half typed when
                    the menu closed starts again from the saved one. */}
                <DateField
                  size="sm"
                  aria-label={t('applications.card.interviewDate')}
                  value={isoToDateInput(application.interviewAt)}
                  onChange={(day) =>
                    onInterviewAtChange(
                      application.applicationId,
                      day ? dateInputToIso(day) : null,
                    )
                  }
                  className="min-w-0 flex-1"
                />
                {application.interviewAt && (
                  <button
                    type="button"
                    aria-label={t('applications.card.clearInterviewDate')}
                    title={t('applications.card.clearInterviewDate')}
                    onClick={() =>
                      onInterviewAtChange(application.applicationId, null)
                    }
                    className="text-text-weakest hover:text-text shrink-0 cursor-pointer rounded px-1 focus-ring"
                  >
                    <iconMap.times size={14} aria-hidden="true" />
                  </button>
                )}
              </div>

              <hr className="border-border my-1.5" />
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  closeMenu();
                  setIsDeleteModalOpen(true);
                }}
                className="text-body-s text-error hover:bg-error-weaker focus-visible:bg-error-weaker flex w-full cursor-pointer items-center gap-2.5 px-3 py-1.5 text-left outline-none"
              >
                <TrashIcon size={15} aria-hidden="true" className="shrink-0" />
                {t('common:actions.delete')}
              </button>
            </div>
          )}
        </div>
      </div>

      <ConfirmModal
        isOpen={isDeleteModalOpen}
        title={t('applications.deleteModal.title')}
        message={
          applicationName(application)
            ? t('applications.deleteModal.message', {
                company: applicationName(application),
              })
            : t('applications.deleteModal.messageUnnamed')
        }
        confirmLabel={t('common:actions.delete')}
        cancelLabel={t('common:actions.cancel')}
        confirmColor="error"
        icon="trash"
        onConfirm={() => {
          onDelete(application.applicationId);
          setIsDeleteModalOpen(false);
        }}
        onCancel={() => setIsDeleteModalOpen(false)}
      />

      <InterviewDateLine
        interviewAt={application.interviewAt}
        isExpected={application.status === 'interview'}
        disabled={isPending}
        onChange={(interviewAt) =>
          onInterviewAtChange(application.applicationId, interviewAt)
        }
      />

      {/* Sent date: a fact like the interview line, so it sits with it. Beside
          the action it wrapped to two lines in a column. */}
      <div className="mt-0.5 flex items-center gap-1.5">
        <SentIcon
          size={14}
          aria-hidden="true"
          className="text-text-weakest shrink-0"
        />
        <span className="text-body-s text-text-weakest">
          {t('applications.card.sentAgo', {
            distance: formatDistanceToNow(new Date(application.appliedAt), {
              addSuffix: true,
              locale: dateFnsLocale,
            }),
          })}
        </span>
      </div>

      <div className="border-border mt-2.5 flex items-center justify-between gap-2 border-t pt-2">
        <button
          type="button"
          onClick={() => onOpenTraining(application.applicationId)}
          className="inline-flex min-h-6 items-center text-body-s-strong text-accent hover:text-accent-hover cursor-pointer rounded-button focus-ring"
        >
          {t('applications.card.openRoadmap')}
        </button>
        {aside}
        {canDrag && (
          <button
            ref={setActivatorNodeRef}
            {...attributes}
            type="button"
            {...DRAG_SURFACE}
            aria-label={t('applications.board.drag.handle', {
              name:
                applicationName(application) ??
                t('applications.card.unknownCompany'),
            })}
            className={`text-text-weaker hover:text-text inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md transition-colors focus-ring ${
              isDragging ? 'cursor-grabbing' : 'cursor-grab'
            }`}
          >
            <DragIcon size={16} aria-hidden="true" />
          </button>
        )}
      </div>
    </div>
  );
};
