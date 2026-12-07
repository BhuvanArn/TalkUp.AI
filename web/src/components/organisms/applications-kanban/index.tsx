import {
  ApplicationCard,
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
  PointerSensor,
  useDroppable,
  useSensor,
  useSensors,
} from '@dnd-kit/core';
import type { ParseKeys } from 'i18next';
import { useTranslation } from 'react-i18next';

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
    dotClass: 'bg-status-sent',
    Icon: iconMap.send,
    emptyHintKey: 'applications.board.emptyHints.sent',
  },
  {
    status: 'interview',
    dotClass: 'bg-warning',
    Icon: iconMap.schedule,
    emptyHintKey: 'applications.board.emptyHints.interview',
  },
  {
    status: 'accepted',
    dotClass: 'bg-success',
    Icon: iconMap['check-circle'],
    emptyHintKey: 'applications.board.emptyHints.accepted',
  },
  {
    status: 'rejected',
    dotClass: 'bg-error',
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
}

const KanbanColumn = ({
  status,
  dotClass,
  Icon,
  emptyHintKey,
  applications,
  ...cardHandlers
}: {
  status: ApplicationStatus;
  dotClass: string;
  Icon: IconComponent;
  emptyHintKey: ParseKeys<'app'>;
  applications: Application[];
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

  return (
    <section
      ref={setNodeRef}
      data-testid={`kanban-column-${status}`}
      aria-label={t(STATUS_LABEL_KEYS[status])}
      className={`bg-surface-raised flex h-full min-h-[180px] flex-col gap-2.5 rounded-card p-3 ${
        isOver ? 'ring-accent ring-2' : ''
      }`}
    >
      <h3 className="text-label-s text-text-idle flex items-center gap-2 font-bold tracking-wide uppercase">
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

      {applications.map((app) => (
        <ApplicationCard
          key={app.applicationId}
          application={app}
          isPending={cardHandlers.pendingIds.has(app.applicationId)}
          onStatusChange={cardHandlers.onStatusChange}
          onDelete={cardHandlers.onDelete}
          onInterviewAtChange={cardHandlers.onInterviewAtChange}
          onOpenTraining={cardHandlers.onOpenTraining}
        />
      ))}

      {applications.length === 0 && (
        <p className="border-border-strong text-body-s text-text-weakest rounded-lg border-2 border-dashed p-3.5 text-center">
          {t(emptyHintKey)}
        </p>
      )}
    </section>
  );
};

/**
 * 4-column status kanban. Drag & drop moves a card between columns
 * (status PATCH). Pointer drag works on mouse and touch; keyboard drag
 * (Space to pick up, arrows to move, Space to drop, Esc to cancel) works
 * via the KeyboardSensor. The card ▾ menu remains as an explicit fallback.
 * Columns stack vertically on mobile; the PointerSensor still allows
 * touch-drag between the stacked columns.
 */
export const ApplicationsKanban = ({
  applications,
  pendingIds,
  onStatusChange,
  onDelete,
  onInterviewAtChange,
  onOpenTraining,
}: ApplicationsKanbanProps) => {
  // 8px activation distance so simple clicks (menu, training link) don't
  // start a drag. KeyboardSensor makes the draggable handle (which dnd-kit
  // already exposes as a focusable role="button") operable via the keyboard.
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 8 } }),
    useSensor(KeyboardSensor),
  );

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
      <div className="grid min-h-full flex-1 grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {COLUMNS.map(({ status, dotClass, Icon, emptyHintKey }) => (
          <KanbanColumn
            key={status}
            status={status}
            dotClass={dotClass}
            Icon={Icon}
            emptyHintKey={emptyHintKey}
            applications={applications.filter((app) => app.status === status)}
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
