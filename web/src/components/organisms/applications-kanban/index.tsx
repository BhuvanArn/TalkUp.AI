import {
  ApplicationCard,
  STATUS_DOT_CLASS,
  STATUS_LABEL_KEYS,
} from '@/components/molecules/application-card';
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
import { useEffect, useRef } from 'react';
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
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 8 } }),
    useSensor(TouchSensor, {
      activationConstraint: { delay: 250, tolerance: 5 },
    }),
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
