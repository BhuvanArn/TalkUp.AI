import { Highlight } from '@/components/atoms/highlight';
import { iconMap } from '@/components/atoms/icon/icon-map';
import { ConfirmModal } from '@/components/molecules/confirm-modal';
import { useLocale } from '@/hooks/i18n/useLocale';
import { useDateInputDraft } from '@/hooks/utils/useDateInputDraft';
import type {
  Application,
  ApplicationStatus,
} from '@/services/applications/types';
import { applicationName, applicationSubtitle } from '@/utils/applicationName';
import {
  MAX_DATE_INPUT,
  dateInputToIso,
  isCompleteDateInput,
  isDateInputHalfTyped,
  isoToDateInput,
} from '@/utils/date-input';
import { useDraggable } from '@dnd-kit/core';
import type { DraggableSyntheticListeners } from '@dnd-kit/core';
import { format } from 'date-fns/format';
import { formatDistanceToNow } from 'date-fns/formatDistanceToNow';
import type { ParseKeys } from 'i18next';
import { useEffect, useRef, useState } from 'react';
import type { SyntheticEvent } from 'react';
import { useTranslation } from 'react-i18next';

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
const DragIcon = iconMap.applications;
const ChevronIcon = iconMap['caret-down'];
const TrashIcon = iconMap.delete;

/** Parts of the card that keep their own press: the menu (its trigger, items
 * and date field, and its calendar once PR 292 lands) and the training link. The
 * delete modal is handled apart: the card does not drag while it is open. */
const OWN_PRESS_SELECTOR =
  'button, a, input, select, textarea, label, [role="menu"]';

/**
 * The whole card is the pointer drag surface (issue 284), so the sensors' press
 * listeners sit on the card and skip presses that start on a part with its own
 * press, or outside the card's DOM (a portal, whose events bubble through
 * React). Keyboard listeners pass through: dnd-kit only starts a keyboard drag
 * from the activator node (the focusable header).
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
            )
              return;
            const card = event.currentTarget;
            const target = event.target;
            if (!(target instanceof Element) || !card.contains(target)) return;
            if (target.closest(OWN_PRESS_SELECTOR)) return;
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
}

/**
 * The interview date in the card's menu. It is mounted each time the menu
 * opens, so its draft starts from the saved date: a year left half typed
 * when the menu closed is not shown again. Saves only complete days; see
 * useDateInputDraft.
 */
const InterviewDateInput = ({
  label,
  interviewAt,
  onChange,
}: {
  label: string;
  interviewAt: string | null;
  onChange: (iso: string | null) => void;
}) => {
  const { draft, setDraft, revertIncomplete } = useDateInputDraft(
    isoToDateInput(interviewAt),
  );
  return (
    <input
      type="date"
      aria-label={label}
      max={MAX_DATE_INPUT}
      value={draft}
      onChange={(e) => {
        const val = e.target.value;
        setDraft(val);
        if (isDateInputHalfTyped(e.target)) return;
        if (!val) onChange(null);
        else if (isCompleteDateInput(val)) onChange(dateInputToIso(val));
      }}
      onBlur={(e) => revertIncomplete(e.currentTarget)}
      className="text-body-s text-text bg-surface border-border focus-visible:border-accent min-w-0 flex-1 cursor-pointer rounded border px-2 py-1 outline-none"
    />
  );
};

/**
 * Kanban card for one job application. A clearly bounded header (company + role)
 * is the keyboard drag handle; a pointer drags the whole card, past a small
 * threshold so a click stays a click. Below it sit the applied date, an
 * interview-date row, the training link, and a ▾ menu (status fallback, set
 * interview date, delete with inline confirm).
 */
export const ApplicationCard = ({
  application,
  isPending,
  onStatusChange,
  onDelete,
  onInterviewAtChange,
  onOpenTraining,
  highlight,
}: ApplicationCardProps) => {
  const { t } = useTranslation(['app', 'common']);
  const { dateFnsLocale } = useLocale();
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
  const menuContainerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    isDragging,
  } = useDraggable({
    id: application.applicationId,
    disabled: isPending,
  });

  const style = transform
    ? { transform: `translate(${transform.x}px, ${transform.y}px)` }
    : undefined;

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
      {...(isDeleteModalOpen ? {} : pressFromCardBody(listeners))}
      data-testid="application-card"
      className={`bg-surface-card border-border rounded-card border p-3 transition-colors select-none [-webkit-touch-callout:none] [&_[role=menu]]:select-text [&_:is(input,textarea,[contenteditable])]:select-text ${
        isPending
          ? 'opacity-60'
          : isDeleteModalOpen
            ? ''
            : isDragging
              ? 'group z-10 cursor-grabbing border-border-strong shadow-lg'
              : 'group hover:border-border-strong cursor-grab active:cursor-grabbing'
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        {/* Bounded header: the keyboard handle (Space or Enter picks the card
            up). The pointer drags the whole card; see pressFromCardBody. Its
            cursor follows the card's, over the base role="button" pointer. */}
        <div
          ref={setActivatorNodeRef}
          {...attributes}
          className="bg-surface-raised border-border flex min-w-6 flex-1 cursor-[inherit] items-center gap-2.5 rounded-lg border p-2 focus-ring"
        >
          <span
            aria-hidden="true"
            className="bg-surface-card text-primary text-body-s-strong flex h-8 w-8 shrink-0 items-center justify-center rounded-lg font-display"
          >
            {(application.companyName ?? '?').charAt(0).toUpperCase()}
          </span>
          <span className="min-w-0 flex-1">
            <span className="text-body-m text-text block truncate font-bold font-display">
              <Highlight
                text={
                  applicationName(application) ??
                  t('applications.card.unknownCompany')
                }
                query={highlight}
              />
            </span>
            <span className="text-body-s text-text-idle block truncate">
              <Highlight
                text={applicationSubtitle(
                  application,
                  t('applications.card.unknownRole'),
                )}
                query={highlight}
              />
            </span>
          </span>
          <DragIcon
            size={15}
            aria-hidden="true"
            className="text-text-weakest shrink-0 opacity-0 transition-opacity group-hover:opacity-100"
          />
        </div>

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
                <InterviewDateInput
                  label={t('applications.card.interviewDate')}
                  interviewAt={application.interviewAt}
                  onChange={(iso) =>
                    onInterviewAtChange(application.applicationId, iso)
                  }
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

      {/* Interview status: an explicit scheduled/not-scheduled line, most useful
          in the Interview column but shown whenever a date is set. */}
      <div className="mt-2.5 flex items-center gap-1.5">
        <CalendarIcon
          size={14}
          aria-hidden="true"
          className={
            application.interviewAt ? 'text-accent' : 'text-text-weakest'
          }
        />
        {application.interviewAt ? (
          <span className="text-body-s text-text-weak">
            {t('applications.card.interviewOn', {
              date: format(new Date(application.interviewAt), 'd MMM yyyy', {
                locale: dateFnsLocale,
              }),
            })}
          </span>
        ) : (
          <span className="text-body-s text-text-weakest">
            {t('applications.card.noInterview')}
          </span>
        )}
      </div>

      {/* Sent date: a fact like the interview line, so it sits with it. Beside
          the action it wrapped to two lines in a column. */}
      <div className="mt-1 flex items-center gap-1.5">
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

      <div className="border-border mt-2.5 border-t pt-2">
        <button
          type="button"
          onClick={() => onOpenTraining(application.applicationId)}
          className="text-body-s-strong text-accent hover:text-accent-hover cursor-pointer rounded-button focus-ring"
        >
          {t('applications.card.resumeTraining')}
        </button>
      </div>
    </div>
  );
};
