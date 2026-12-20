import {
  ApplicationCard,
  STATUS_DOT_CLASS,
  STATUS_LABEL_KEYS,
} from '@/components/molecules/application-card';
import { PHONE_QUERY, useMediaQuery } from '@/hooks/ui/useMediaQuery';
import type {
  Application,
  ApplicationStatus,
} from '@/services/applications/types';
import {
  DndContext,
  DragEndEvent,
  KeyboardSensor,
  MouseSensor,
  TouchSensor,
  useDroppable,
  useSensor,
  useSensors,
} from '@dnd-kit/core';
import type { ParseKeys } from 'i18next';
import { type KeyboardEvent, useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '../../atoms/button';
import { iconMap } from '../../atoms/icon/icon-map';

type IconComponent = (typeof iconMap)[keyof typeof iconMap];

const COLUMNS: {
  status: ApplicationStatus;
  dotClass: string;
  Icon: IconComponent;
  emptyHintKey: ParseKeys<'app'>;
}[] = [
  {
    status: 'sent',
    dotClass: STATUS_DOT_CLASS.sent,
    Icon: iconMap.send,
    emptyHintKey: 'applications.board.emptyHints.sent',
  },
  {
    status: 'interview',
    dotClass: STATUS_DOT_CLASS.interview,
    Icon: iconMap.schedule,
    emptyHintKey: 'applications.board.emptyHints.interview',
  },
  {
    status: 'accepted',
    dotClass: STATUS_DOT_CLASS.accepted,
    Icon: iconMap['check-circle'],
    emptyHintKey: 'applications.board.emptyHints.accepted',
  },
  {
    status: 'rejected',
    dotClass: STATUS_DOT_CLASS.rejected,
    Icon: iconMap.times,
    emptyHintKey: 'applications.board.emptyHints.rejected',
  },
];

interface ApplicationsKanbanProps {
  applications: Application[];
  /** Ids with an in-flight status/delete mutation (cards frozen). */
  pendingIds: Set<string>;
  onStatusChange: (applicationId: string, status: ApplicationStatus) => void;
  onDelete: (applicationId: string) => void;
  onInterviewAtChange: (
    applicationId: string,
    interviewAt: string | null,
  ) => void;
  onOpenTraining: (applicationId: string) => void;
  /** Search text, marked in the cards. */
  query?: string;
  /** A search or filter is on: empty columns say "None here" instead of a
   * drop hint. */
  isFiltered?: boolean;
  /** Rejected column folded to a one-line summary (Figma Ap3). Omit to never
   * fold it. */
  rejectedCollapsed?: boolean;
  onRejectedCollapsedChange?: (collapsed: boolean) => void;
}

const KanbanColumn = ({
  status,
  dotClass,
  Icon,
  emptyHintKey,
  applications,
  query,
  isFiltered,
  collapsed,
  onCollapsedChange,
  ...cardHandlers
}: {
  status: ApplicationStatus;
  dotClass: string;
  Icon: IconComponent;
  emptyHintKey: ParseKeys<'app'>;
  applications: Application[];
  query?: string;
  isFiltered?: boolean;
  /** Undefined: this column cannot fold. */
  collapsed?: boolean;
  onCollapsedChange?: (collapsed: boolean) => void;
  pendingIds: Set<string>;
  onStatusChange: (applicationId: string, status: ApplicationStatus) => void;
  onDelete: (applicationId: string) => void;
  onInterviewAtChange: (
    applicationId: string,
    interviewAt: string | null,
  ) => void;
  onOpenTraining: (applicationId: string) => void;
}) => {
  const { t } = useTranslation('app');
  const { setNodeRef, isOver } = useDroppable({ id: status });
  const toggleRef = useRef<HTMLButtonElement>(null);
  const canFold = collapsed !== undefined && applications.length > 0;
  const isFolded = canFold && collapsed;

  // Show and Hide are two buttons in two places: after a toggle, focus moves
  // to the one that replaced the button just pressed.
  const toggledRef = useRef(false);
  useEffect(() => {
    if (!toggledRef.current) return;
    toggledRef.current = false;
    toggleRef.current?.focus();
  }, [isFolded]);
  const fold = (next: boolean) => {
    toggledRef.current = true;
    onCollapsedChange?.(next);
  };

  return (
    <section
      ref={setNodeRef}
      data-testid={`kanban-column-${status}`}
      aria-label={t(STATUS_LABEL_KEYS[status])}
      className={`bg-surface-raised flex h-full min-h-[180px] flex-col gap-2.5 rounded-card p-3 ${
        isOver ? 'ring-accent ring-2' : ''
      }`}
    >
      <div className="flex items-center gap-2">
        <h3
          className="text-label-s text-text-idle flex min-w-0 flex-1 items-center gap-2 font-bold tracking-wide uppercase" // design-ok: existing Figma column header
        >
          <span
            aria-hidden="true"
            className={`h-2 w-2 shrink-0 rounded-full ${dotClass}`}
          />
          <Icon
            size={15}
            aria-hidden="true"
            className="text-text-weak shrink-0"
          />
          {t(STATUS_LABEL_KEYS[status])}
          <span className="bg-surface-card ml-auto rounded-full px-2">
            {applications.length}
          </span>
        </h3>
        {canFold && !isFolded && (
          <Button
            ref={toggleRef}
            type="button"
            variant="text"
            color="accent"
            size="xs"
            aria-expanded
            onClick={() => fold(true)}
            // accent-hover: plain accent is 4.2:1 on the column's grey.
            className="text-accent-hover shrink-0"
          >
            {t('applications.board.hide')}
          </Button>
        )}
      </div>

      {isFolded && (
        <div className="flex flex-col items-start gap-1">
          <p className="text-body-s text-text-weak">
            {t('applications.board.rejectedHidden', {
              count: applications.length,
            })}
          </p>
          <Button
            ref={toggleRef}
            type="button"
            variant="text"
            color="accent"
            size="xs"
            aria-expanded={false}
            onClick={() => fold(false)}
            className="text-accent-hover"
          >
            {t('applications.board.show')}
          </Button>
        </div>
      )}

      {!isFolded &&
        applications.map((app) => (
          <ApplicationCard
            key={app.applicationId}
            application={app}
            isPending={cardHandlers.pendingIds.has(app.applicationId)}
            onStatusChange={cardHandlers.onStatusChange}
            onDelete={cardHandlers.onDelete}
            onInterviewAtChange={cardHandlers.onInterviewAtChange}
            onOpenTraining={cardHandlers.onOpenTraining}
            highlight={query}
          />
        ))}

      {applications.length === 0 && (
        <p className="border-border-strong text-body-s text-text-weakest rounded-lg border-2 border-dashed p-3.5 text-center">
          {t(isFiltered ? 'applications.board.noneHere' : emptyHintKey)}
        </p>
      )}
    </section>
  );
};

/** What an empty status tab says on a phone: no card to drop there. */
const TAB_EMPTY_KEYS = {
  sent: 'applications.board.tabEmpty.sent',
  interview: 'applications.board.tabEmpty.interview',
  accepted: 'applications.board.tabEmpty.accepted',
  rejected: 'applications.board.tabEmpty.rejected',
} as const satisfies Record<ApplicationStatus, ParseKeys<'app'>>;

/** The tab a phone opens on: interviews first, the next step to prepare. */
const firstTab = (counts: Record<ApplicationStatus, number>) =>
  counts.interview > 0
    ? 'interview'
    : (COLUMNS.find(({ status }) => counts[status] > 0)?.status ?? 'sent');

/**
 * Phones (backlog M1): the four statuses become four tabs of equal width, the
 * count above the label, over the one list they choose. A card changes status
 * from its menu: there is no other column on screen to drop it in.
 */
const StatusTabs = ({
  applications,
  query,
  isFiltered,
  ...cardHandlers
}: {
  applications: Application[];
  query?: string;
  isFiltered?: boolean;
  pendingIds: Set<string>;
  onStatusChange: (applicationId: string, status: ApplicationStatus) => void;
  onDelete: (applicationId: string) => void;
  onInterviewAtChange: (
    applicationId: string,
    interviewAt: string | null,
  ) => void;
  onOpenTraining: (applicationId: string) => void;
}) => {
  const { t } = useTranslation('app');
  const baseId = useId();
  const tabRefs = useRef<Partial<Record<ApplicationStatus, HTMLButtonElement>>>(
    {},
  );
  const counts = Object.fromEntries(
    COLUMNS.map(({ status }) => [
      status,
      applications.filter((app) => app.status === status).length,
    ]),
  ) as Record<ApplicationStatus, number>;
  const [chosen, setChosen] = useState<ApplicationStatus>(() =>
    firstTab(counts),
  );
  // A search that empties the open tab shows the first one it still fills,
  // so the hits are never one tap away.
  const active =
    isFiltered && counts[chosen] === 0 && applications.length > 0
      ? firstTab(counts)
      : chosen;
  const visible = applications.filter((app) => app.status === active);

  // Arrows, Home and End move between tabs (WAI-ARIA tabs pattern).
  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    const index = COLUMNS.findIndex(({ status }) => status === active);
    const next = {
      ArrowRight: (index + 1) % COLUMNS.length,
      ArrowLeft: (index - 1 + COLUMNS.length) % COLUMNS.length,
      Home: 0,
      End: COLUMNS.length - 1,
    }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    const status = COLUMNS[next].status;
    setChosen(status);
    tabRefs.current[status]?.focus();
  };

  return (
    <div className="flex flex-1 flex-col gap-3">
      <div
        role="tablist"
        aria-label={t('applications.board.tabsLabel')}
        className="grid grid-cols-4 gap-2"
      >
        {COLUMNS.map(({ status }) => {
          const selected = status === active;
          return (
            <button
              key={status}
              ref={(node) => {
                if (node) tabRefs.current[status] = node;
              }}
              type="button"
              role="tab"
              id={`${baseId}-tab-${status}`}
              aria-selected={selected}
              aria-controls={`${baseId}-panel`}
              tabIndex={selected ? 0 : -1}
              onClick={() => setChosen(status)}
              onKeyDown={onKeyDown}
              className={`focus-ring flex min-h-14 min-w-0 cursor-pointer flex-col items-center justify-center rounded-button px-1 transition-colors ${
                selected
                  ? 'bg-accent text-on-accent'
                  : 'bg-surface-raised text-text-weaker hover:text-text'
              }`}
            >
              <span aria-hidden="true" className="text-button-l font-semibold">
                {counts[status]}
              </span>
              <span className="text-button-s w-full truncate text-center">
                {t(STATUS_LABEL_KEYS[status])}
              </span>
              <span className="sr-only">
                {t('applications.board.tabCount', { count: counts[status] })}
              </span>
            </button>
          );
        })}
      </div>

      <div
        role="tabpanel"
        id={`${baseId}-panel`}
        aria-labelledby={`${baseId}-tab-${active}`}
        className="flex flex-col gap-2.5"
      >
        {visible.map((app) => (
          <ApplicationCard
            key={app.applicationId}
            application={app}
            isPending={cardHandlers.pendingIds.has(app.applicationId)}
            onStatusChange={cardHandlers.onStatusChange}
            onDelete={cardHandlers.onDelete}
            onInterviewAtChange={cardHandlers.onInterviewAtChange}
            onOpenTraining={cardHandlers.onOpenTraining}
            highlight={query}
          />
        ))}
        {visible.length === 0 && (
          <p className="border-border-strong text-body-s text-text-weak rounded-lg border-2 border-dashed p-3.5 text-center">
            {t(
              isFiltered
                ? 'applications.board.noneHere'
                : TAB_EMPTY_KEYS[active],
            )}
          </p>
        )}
      </div>
    </div>
  );
};

/**
 * 4-column status kanban. Drag & drop moves a card between columns
 * (status PATCH). A card drags from anywhere on it: with the mouse past 8px,
 * with a finger after a 250ms press (a quick swipe still scrolls the stacked
 * columns on mobile). Keyboard drag (Space or Enter on the card header to pick
 * up, arrows to move, Space to drop, Esc to cancel) works via the
 * KeyboardSensor. The card ▾ menu remains as an explicit fallback.
 */
export const ApplicationsKanban = ({
  applications,
  pendingIds,
  onStatusChange,
  onDelete,
  onInterviewAtChange,
  onOpenTraining,
  query,
  isFiltered,
  rejectedCollapsed,
  onRejectedCollapsedChange,
}: ApplicationsKanbanProps) => {
  // Mouse: an 8px activation distance, so a click on the card stays a click.
  // Touch: a 250ms press with 5px of tolerance, so a swipe that starts on a
  // card scrolls the page instead of grabbing the card. KeyboardSensor makes
  // the card header (a focusable role="button" from dnd-kit) operable via the
  // keyboard.
  const isPhone = useMediaQuery(PHONE_QUERY);
  const touchSensor = useSensor(TouchSensor, {
    activationConstraint: { delay: 250, tolerance: 5 },
  });
  // On a phone the statuses are tabs: no column to drop a card in, so a
  // long press does not pick it up.
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 8 } }),
    isPhone ? null : touchSensor,
    useSensor(KeyboardSensor),
  );

  const isRejectedFolded =
    rejectedCollapsed === true &&
    applications.some((app) => app.status === 'rejected');

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over) return;
    const applicationId = String(active.id);
    const status = over.id as ApplicationStatus;
    const current = applications.find(
      (app) => app.applicationId === applicationId,
    );
    if (current && current.status !== status) {
      onStatusChange(applicationId, status);
    }
  };

  if (isPhone) {
    return (
      <DndContext sensors={sensors}>
        <StatusTabs
          applications={applications}
          query={query}
          isFiltered={isFiltered}
          pendingIds={pendingIds}
          onStatusChange={onStatusChange}
          onDelete={onDelete}
          onInterviewAtChange={onInterviewAtChange}
          onOpenTraining={onOpenTraining}
        />
      </DndContext>
    );
  }

  return (
    <DndContext sensors={sensors} onDragEnd={handleDragEnd}>
      {/* A folded Rejected column keeps a narrow strip on wide screens, so the
          three active columns get the room. */}
      <div
        className={`grid min-h-full flex-1 grid-cols-1 gap-3 sm:grid-cols-2 ${
          isRejectedFolded
            ? 'xl:grid-cols-[repeat(3,minmax(0,1fr))_minmax(0,11rem)]'
            : 'xl:grid-cols-4'
        }`}
      >
        {COLUMNS.map(({ status, dotClass, Icon, emptyHintKey }) => (
          <KanbanColumn
            key={status}
            status={status}
            dotClass={dotClass}
            Icon={Icon}
            emptyHintKey={emptyHintKey}
            applications={applications.filter((app) => app.status === status)}
            query={query}
            isFiltered={isFiltered}
            collapsed={status === 'rejected' ? rejectedCollapsed : undefined}
            onCollapsedChange={onRejectedCollapsedChange}
            pendingIds={pendingIds}
            onStatusChange={onStatusChange}
            onDelete={onDelete}
            onInterviewAtChange={onInterviewAtChange}
            onOpenTraining={onOpenTraining}
          />
        ))}
      </div>
    </DndContext>
  );
};
