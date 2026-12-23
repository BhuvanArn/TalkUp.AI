import {
  ApplicationCard,
  STATUS_DOT_CLASS,
  STATUS_LABEL_KEYS,
} from '@/components/molecules/application-card';
import {
  ApplicationTrack,
  MiniTrack,
} from '@/components/molecules/application-track';
import { PHONE_QUERY, useMediaQuery } from '@/hooks/ui/useMediaQuery';
import {
  TRACK_STEPS,
  type TrackStep,
  stepOf,
} from '@/services/applications/next-step';
import type {
  Application,
  ApplicationStatus,
} from '@/services/applications/types';
import { applicationName } from '@/utils/applicationName';
import {
  Active,
  DndContext,
  DragEndEvent,
  KeyboardCoordinateGetter,
  KeyboardSensor,
  MouseSensor,
  Over,
  TouchSensor,
  useDroppable,
  useSensor,
  useSensors,
} from '@dnd-kit/core';
import type { ParseKeys } from 'i18next';
import { useEffect, useId, useRef, useState } from 'react';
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

/** The button that folds or shows the Rejected column: where the focus goes
 * when a card moves into the folded column. */
export const REJECTED_TOGGLE_ID = 'applications-rejected-toggle';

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
  const { setNodeRef, isOver, active } = useDroppable({ id: status });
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
            id={REJECTED_TOGGLE_ID}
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
            id={REJECTED_TOGGLE_ID}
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
        // A drop zone only while a card is in the air; at rest, a plain line.
        <p
          className={`text-body-s text-text-weak ${
            active
              ? 'border-border-strong rounded-lg border-2 border-dashed p-3.5 text-center'
              : ''
          }`}
        >
          {t(isFiltered ? 'applications.board.noneHere' : emptyHintKey)}
        </p>
      )}
    </section>
  );
};

const NEXT_KEYS = ['ArrowRight', 'ArrowDown'];
const PREVIOUS_KEYS = ['ArrowLeft', 'ArrowUp'];

/** A column's header: the card lands under it. */
const COLUMN_HEADER_PX = 40;

/**
 * Keyboard drag goes a column per arrow, not dnd-kit's 25 px, which took a
 * dozen presses. The card keeps its height on the page, within the column: on a
 * long board, the top of the column may be far above the screen. Where the
 * columns take two rows, the next one may be off screen too: the page scrolls
 * to it, which dnd-kit only does for the up and down arrows.
 */
const toNextColumn: KeyboardCoordinateGetter = (
  event,
  { context, currentCoordinates },
) => {
  const step = NEXT_KEYS.includes(event.code)
    ? 1
    : PREVIOUS_KEYS.includes(event.code)
      ? -1
      : 0;
  if (step === 0) return;
  event.preventDefault();
  const from = COLUMNS.findIndex(({ status }) => status === context.over?.id);
  const target = COLUMNS[from + step];
  const rect = from >= 0 && target && context.droppableRects.get(target.status);
  if (!rect) return;
  const height = context.collisionRect?.height ?? 0;
  const y = Math.max(
    rect.top + COLUMN_HEADER_PX,
    Math.min(currentCoordinates.y, rect.bottom - height),
  );
  const [scroller] = context.scrollableAncestors;
  const view = scroller?.getBoundingClientRect();
  if (!view) return { x: rect.left + 12, y };
  const before = scroller.scrollTop;
  if (y < view.top) {
    scroller.scrollTop += y - view.top;
  } else if (y + height > view.bottom) {
    scroller.scrollTop += y + height - view.bottom;
  }
  return {
    x: rect.left + 12,
    // The page may end before the card fits under the column's header.
    y: Math.min(y - (scroller.scrollTop - before), view.bottom - height),
  };
};

/** What an empty step says on a phone: no card to drop there. */
const STEP_EMPTY_KEYS = {
  sent: 'applications.board.tabEmpty.sent',
  interview: 'applications.board.tabEmpty.interview',
  answer: 'applications.board.tabEmpty.answer',
} as const satisfies Record<TrackStep, ParseKeys<'app'>>;

/** The step a phone opens on: interviews first, the next step to prepare. */
const firstStep = (counts: Record<TrackStep, number>): TrackStep =>
  counts.interview > 0
    ? 'interview'
    : (TRACK_STEPS.find((step) => counts[step] > 0) ?? 'sent');

/** The answer step lists the offers, then the refusals, each under its name. */
const ANSWER_STATUSES = ['accepted', 'rejected'] as const;

/** The track's sticky band. White is the signed-in page surface on a
 * phone, so the band matches the page it covers. */
const STICKY_TRACK_CLASS =
  'sticky top-0 z-10 -mx-6 border-b bg-white px-6 transition-colors duration-240 motion-reduce:transition-none'; // design-ok: bg-white is the signed-in page surface on a phone

/** Cards of a step rise in one after the other, the first few only. */
const STAGGER_MS = 60;
const STAGGER_MAX = 5;

/**
 * Whether the element sits above the top of its scrolling `main`, so the
 * track right under it is stuck. False where IntersectionObserver is missing.
 */
const useScrolledPast = () => {
  const ref = useRef<HTMLDivElement>(null);
  const [past, setPast] = useState(false);
  useEffect(() => {
    const node = ref.current;
    if (!node || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      ([entry]) =>
        setPast(
          !entry.isIntersecting &&
            entry.boundingClientRect.top < (entry.rootBounds?.top ?? 0),
        ),
      { root: node.closest('main') },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  return [ref, past] as const;
};

/**
 * Phones (pistes m1-mobile-bis, B): the track of an application (sent,
 * interview, answer) over the one list of the chosen step. The track sticks
 * under the top bar, smaller, once the list scrolls. A card changes status
 * from its menu: there is no other column on screen to drop it in.
 */
const PhoneTrack = ({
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
  const panelId = `${baseId}-panel`;
  const [sentinelRef, stuck] = useScrolledPast();
  const counts = Object.fromEntries(
    TRACK_STEPS.map((step) => [
      step,
      applications.filter((app) => stepOf(app.status) === step).length,
    ]),
  ) as Record<TrackStep, number>;
  const answers = {
    accepted: applications.filter((app) => app.status === 'accepted').length,
    rejected: applications.filter((app) => app.status === 'rejected').length,
  };
  const [active, setActive] = useState<TrackStep>(() => firstStep(counts));
  // Each new search or filter opens on a step it fills, so the hits are never
  // one tap away. Between two changes every step stays selectable, empty ones
  // included ("none here"): the selection always follows the arrows and taps.
  const hitsKey = isFiltered
    ? applications.map((app) => app.applicationId).join()
    : null;
  const [seenHitsKey, setSeenHitsKey] = useState(hitsKey);
  if (hitsKey !== seenHitsKey) {
    setSeenHitsKey(hitsKey);
    if (hitsKey !== null) setActive(firstStep(counts));
  }
  const visible = applications.filter((app) => stepOf(app.status) === active);
  const groups =
    active === 'answer'
      ? ANSWER_STATUSES.map((status) => ({
          status,
          apps: visible.filter((app) => app.status === status),
        })).filter(({ apps }) => apps.length > 0)
      : [{ status: null, apps: visible }];

  let order = 0;
  const card = (app: Application) => {
    const delay = Math.min(order++, STAGGER_MAX) * STAGGER_MS;
    return (
      <div
        key={app.applicationId}
        style={{ animationDelay: `${delay}ms` }}
        className="motion-safe:animate-[rise-in_320ms_ease-out_both]"
      >
        <ApplicationCard
          application={app}
          isPending={cardHandlers.pendingIds.has(app.applicationId)}
          onStatusChange={cardHandlers.onStatusChange}
          onDelete={cardHandlers.onDelete}
          onInterviewAtChange={cardHandlers.onInterviewAtChange}
          onOpenTraining={cardHandlers.onOpenTraining}
          highlight={query}
          aside={<MiniTrack status={app.status} />}
          canDrag={false}
        />
      </div>
    );
  };

  return (
    <div className="flex flex-1 flex-col">
      <div ref={sentinelRef} aria-hidden="true" />
      {/* Stuck, the track spans the page and a hairline parts it from the
          cards sliding under it. */}
      <div
        className={`${STICKY_TRACK_CLASS} ${
          stuck ? 'border-border' : 'border-transparent'
        }`}
      >
        <ApplicationTrack
          counts={counts}
          answers={answers}
          active={active}
          onChange={setActive}
          baseId={baseId}
          panelId={panelId}
          compact={stuck}
        />
      </div>

      <div
        // A new step mounts a new list, so its cards rise in again.
        key={active}
        role="tabpanel"
        id={panelId}
        aria-labelledby={`${baseId}-tab-${active}`}
        className="mt-3 flex flex-col gap-2.5"
      >
        {groups.map(({ status, apps }) =>
          status ? (
            <section
              key={status}
              aria-label={t(STATUS_LABEL_KEYS[status])}
              className="flex flex-col gap-2.5"
            >
              <h3 className="text-button-s text-text-weak flex items-center gap-2 font-semibold">
                <span
                  aria-hidden="true"
                  className={`h-2 w-2 rounded-full ${STATUS_DOT_CLASS[status]}`}
                />
                {t(STATUS_LABEL_KEYS[status])}
                <span className="text-text-weaker font-normal tabular-nums">
                  {apps.length}
                </span>
              </h3>
              {apps.map(card)}
            </section>
          ) : (
            apps.map(card)
          ),
        )}
        {visible.length === 0 && (
          <p className="text-body-s text-text-weak py-3.5 text-center">
            {t(
              isFiltered
                ? 'applications.board.noneHere'
                : STEP_EMPTY_KEYS[active],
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
 * columns on mobile). Keyboard drag (Space or Enter on the card's handle to
 * pick up, an arrow per column, Space to drop, Esc to cancel) works via the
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
  const { t } = useTranslation('app');
  // Mouse: an 8px activation distance, so a click on the card stays a click.
  // Touch: a 250ms press with 5px of tolerance, so a swipe that starts on a
  // card scrolls the page instead of grabbing the card. KeyboardSensor makes
  // the card's handle operable via the keyboard.
  const isPhone = useMediaQuery(PHONE_QUERY);
  const touchSensor = useSensor(TouchSensor, {
    activationConstraint: { delay: 250, tolerance: 5 },
  });
  const mouseSensor = useSensor(MouseSensor, {
    activationConstraint: { distance: 8 },
  });
  const keyboardSensor = useSensor(KeyboardSensor, {
    coordinateGetter: toNextColumn,
    // At once: during dnd-kit's smooth scroll, the card is over the wrong
    // column, and a quick Space would drop it there.
    scrollBehavior: 'auto',
  });
  // On a phone the statuses are a track over one list: no column to drop a
  // card in, so nothing picks it up (no press, no drag, no Space).
  // Always three arguments: useSensors memoises on them, and their count must
  // not change when the window crosses 768 px.
  const sensors = useSensors(
    isPhone ? null : mouseSensor,
    isPhone ? null : touchSensor,
    isPhone ? null : keyboardSensor,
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

  // dnd-kit speaks English and reads ids out: name the application and the
  // column instead, in the user's language.
  const announce = (
    key: 'picked' | 'over' | 'outside' | 'dropped' | 'cancelled',
    { active, over }: { active: Active; over?: Over | null },
  ) => {
    const application = applications.find(
      (app) => app.applicationId === active.id,
    );
    return t(`applications.board.drag.${key}`, {
      name:
        (application && applicationName(application)) ??
        t('applications.card.unknownCompany'),
      column: over ? t(STATUS_LABEL_KEYS[over.id as ApplicationStatus]) : '',
    });
  };

  if (isPhone) {
    return (
      // Keyed apart from the board's: DndContext uses its sensors as effect
      // dependencies, so their count must not change within an instance. It
      // would warn and skip their setup (the touch listener for iOS).
      <DndContext key="phone" sensors={sensors}>
        <PhoneTrack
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
    <DndContext
      key="board"
      sensors={sensors}
      accessibility={{
        screenReaderInstructions: {
          draggable: t('applications.board.drag.instructions'),
        },
        announcements: {
          onDragStart: (event) => announce('picked', event),
          onDragOver: (event) =>
            announce(event.over ? 'over' : 'outside', event),
          onDragEnd: (event) =>
            announce(event.over ? 'dropped' : 'cancelled', event),
          onDragCancel: (event) => announce('cancelled', event),
        },
      }}
      onDragEnd={handleDragEnd}
    >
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
