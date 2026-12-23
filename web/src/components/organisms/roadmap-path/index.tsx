import { Button } from '@/components/atoms/button';
import { iconMap } from '@/components/atoms/icon/icon-map';
import { NowBadge, RoadmapStep } from '@/components/molecules/roadmap-step';
import { useLocale } from '@/hooks/i18n/useLocale';
import {
  type PathPosition,
  currentPosition,
  lacksGuidance,
  lastPracticeDate,
  lastReview,
  splitSteps,
} from '@/services/applications/roadmap-path';
import type {
  Roadmap,
  RoadmapStrength,
  RoadmapTopic,
  RoadmapTopicChange,
} from '@/services/applications/types';
import { frenchSpacing } from '@/utils/frenchSpacing';
import { practiceDate } from '@/utils/practiceDate';
import { Link } from '@tanstack/react-router';
import { format, isValid } from 'date-fns';
import { useEffect, useId, useRef, useState } from 'react';
import type { ReactNode, Ref } from 'react';
import { useTranslation } from 'react-i18next';

const CheckIcon = iconMap.check;
const SimulationIcon = iconMap.simulations;
const InterviewIcon = iconMap.schedule;
const CaretIcon = iconMap['caret-down'];

/** Loading phrases, one per waiting card: what will land in each step. */
const LOADING_STEP_KEYS = [
  'roadmap.loadingSteps.gaps',
  'roadmap.loadingSteps.order',
  'roadmap.loadingSteps.prepare',
] as const;

/** Delay between two dots lighting up while the path is built. */
const LOADING_DOT_DELAY_S = 0.6;

type DotTone = 'todo' | 'now' | 'done' | 'waiting';

const DOT_TONES: Record<DotTone, string> = {
  todo: 'border-border-input bg-surface-card text-text-weak',
  now: 'border-accent bg-accent text-on-accent',
  done: 'border-success bg-success-weak text-success-active',
  waiting:
    'border-border bg-surface-card text-text-weakest motion-safe:animate-[rail-dot-wait_2.4s_ease-in-out_infinite]',
};

/**
 * One stop of the path: an optional label over it, its dot on the line and
 * its card beside the dot. The line runs down to the next stop. The dot is
 * decorative: the card says in words what its colour shows.
 */
const Stop = ({
  tone,
  dot,
  waitIndex = 0,
  label,
  last = false,
  children,
}: {
  tone: DotTone;
  dot: ReactNode;
  waitIndex?: number;
  label?: string;
  last?: boolean;
  children: ReactNode;
}) => (
  <li className="relative grid grid-cols-[2rem_minmax(0,1fr)] gap-x-3 sm:gap-x-4">
    {label && (
      <h2 className="text-button-m text-text-weak col-start-2 pt-3 pb-2 font-semibold">
        {label}
      </h2>
    )}
    <div className="relative col-start-1 pt-2.5">
      <span
        aria-hidden="true"
        data-rail-dot={tone}
        style={
          tone === 'waiting'
            ? { animationDelay: `${waitIndex * LOADING_DOT_DELAY_S}s` }
            : undefined
        }
        className={`text-label-s relative flex h-8 w-8 items-center justify-center rounded-full border font-semibold ${DOT_TONES[tone]}`}
      >
        {dot}
      </span>
      {!last && (
        <span
          aria-hidden="true"
          className="bg-border-input absolute top-12.5 -bottom-3 left-[15px] w-0.5"
        />
      )}
    </div>
    <div className="col-start-2 min-w-0">{children}</div>
  </li>
);

/** The grey track the white cards sit on (Figma R1). */
const Track = ({
  children,
  ref,
}: {
  children: ReactNode;
  ref?: Ref<HTMLDivElement>;
}) => (
  <div
    ref={ref}
    className="bg-surface-raised rounded-card flex flex-col gap-4 p-3 sm:p-5 lg:p-6"
  >
    {children}
  </div>
);

/** Last stop: the interview itself, with its date once it is known. */
const InterviewStop = ({
  interviewAt,
  arrived = false,
  children,
}: {
  interviewAt: string | null;
  arrived?: boolean;
  children?: ReactNode;
}) => {
  const { t } = useTranslation('app');
  const { dateFnsLocale } = useLocale();
  // An unparsable date falls back to the "set the date" line: format() would
  // throw a RangeError and take the whole page down.
  const date = interviewAt ? new Date(interviewAt) : null;
  const when =
    date && isValid(date)
      ? t('roadmap.interview.date', {
          date: format(date, 'EEEE d MMMM', { locale: dateFnsLocale }),
        })
      : t('roadmap.interview.noDate');
  return (
    <Stop
      last
      tone={arrived ? 'done' : 'todo'}
      dot={arrived ? <CheckIcon size={16} /> : <InterviewIcon size={16} />}
    >
      <div
        className={`rounded-card flex flex-wrap items-center justify-between gap-x-6 gap-y-3 border px-4 py-3.5 sm:px-5 ${
          arrived
            ? 'border-success-weak bg-success-weaker'
            : 'bg-surface-card border-transparent'
        }`}
      >
        <div className="flex min-w-0 flex-col gap-1">
          <h2 className="text-h6 text-text">
            {arrived
              ? t('roadmap.interview.readyTitle')
              : t('roadmap.interview.title')}
          </h2>
          <p className="text-body-s text-text-weak">{when}</p>
        </div>
        {children}
      </div>
    </Stop>
  );
};

/**
 * The path while the AI builds it: the same track, dots lighting up one after
 * the other, and dashed cards saying what each step will hold. The interview
 * is real already. The page marks the region busy and announces the status.
 */
export const RoadmapPathLoading = ({
  interviewAt,
}: {
  interviewAt: string | null;
}) => {
  const { t } = useTranslation('app');
  return (
    <Track>
      <ol data-testid="roadmap-path-loading" className="flex flex-col gap-3">
        {LOADING_STEP_KEYS.map((key, index) => (
          <Stop key={key} tone="waiting" dot={index + 1} waitIndex={index}>
            <div className="border-border-strong rounded-card border border-dashed px-4 py-3.5 sm:px-5">
              <p className="text-body-m text-text-weak">{t(key)}</p>
            </div>
          </Stop>
        ))}
        <InterviewStop interviewAt={interviewAt} />
      </ol>
    </Track>
  );
};

/** First stop, already behind the candidate: what their CV brings. */
const StrengthsCard = ({ strengths }: { strengths: RoadmapStrength[] }) => {
  const { t } = useTranslation('app');
  const [open, setOpen] = useState(false);
  const panelId = useId();
  return (
    <div className="bg-surface-card rounded-card border border-transparent">
      <h2>
        <button
          type="button"
          aria-expanded={open}
          aria-controls={panelId}
          onClick={() => setOpen((value) => !value)}
          className="focus-ring rounded-card flex w-full cursor-pointer items-start justify-between gap-3 px-4 py-3.5 text-left sm:px-5"
        >
          <span className="flex min-w-0 flex-col gap-1">
            <span className="text-h6 text-text">
              {t('roadmap.strengths.title', { count: strengths.length })}
            </span>
            {!open && (
              <span className="text-body-s text-text-weak flex flex-wrap gap-x-4 gap-y-1">
                {strengths.map((strength) => (
                  <span
                    key={strength.title}
                    className="flex min-w-0 items-start gap-1.5"
                  >
                    <CheckIcon
                      size={14}
                      aria-hidden="true"
                      className="text-success mt-0.5 shrink-0"
                    />
                    {frenchSpacing(strength.title)}
                  </span>
                ))}
              </span>
            )}
          </span>
          <CaretIcon
            size={16}
            aria-hidden="true"
            className={`text-text-weak mt-1.5 shrink-0 transition-transform ${
              open ? 'rotate-180' : ''
            }`}
          />
        </button>
      </h2>
      <div id={panelId} hidden={!open}>
        {open && (
          <ul className="flex flex-col gap-3 px-4 pb-5 sm:px-5">
            {strengths.map((strength) => (
              <li key={strength.title} className="max-w-[68ch]">
                <p className="text-body-m text-text font-semibold">
                  {frenchSpacing(strength.title)}
                </p>
                <p className="text-body-m text-text-weak">
                  {frenchSpacing(strength.evidence)}
                </p>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
};

/** One segment per step, in the path's order. The heading says it in words. */
const Progress = ({
  topics,
  position,
}: {
  topics: RoadmapTopic[];
  position: PathPosition;
}) => (
  <div aria-hidden="true" className="flex max-w-md gap-1">
    {topics.map((topic) => {
      const now = position.kind === 'step' && position.title === topic.title;
      return (
        <span
          key={topic.title}
          className={`h-1.5 flex-1 rounded-full ${
            topic.ready ? 'bg-success' : now ? 'bg-accent' : 'bg-border-strong'
          }`}
        />
      );
    })}
  </div>
);

/**
 * What the last simulation changed on the path, or that it is still being
 * read. The verdicts land while the user is on the page: they are announced,
 * so the live region stays there when it is empty.
 */
const ReviewLine = ({
  topics,
  reviewing,
}: {
  topics: RoadmapTopic[];
  reviewing: boolean;
}) => {
  const { t } = useTranslation('app');
  const { intlLocale } = useLocale();
  const review = lastReview(topics);
  let text = '';
  if (reviewing) {
    text = t('roadmap.practice.pending');
  } else if (review) {
    text = t('roadmap.practice.recap', {
      date: practiceDate(review.date, intlLocale),
      verdicts: [
        review.solid > 0 &&
          t('roadmap.practice.recapSolid', { count: review.solid }),
        review.toImprove > 0 &&
          t('roadmap.practice.recapToImprove', { count: review.toImprove }),
      ]
        .filter(Boolean)
        .join(', '),
    });
  }
  return (
    <p role="status" className="text-body-m text-text-weak empty:sr-only">
      {text}
    </p>
  );
};

interface RoadmapPathProps {
  applicationId: string;
  roadmap: Roadmap;
  /** ISO string or null, for the last stop only. */
  interviewAt: string | null;
  /** Simulations that took place for this application. */
  simulationsDone: number;
  /** The last simulation is being matched to the steps. */
  reviewing?: boolean;
  onTopicChange: (change: RoadmapTopicChange) => void;
  /** Opens Tali with the step's question, ready to send. */
  onAskTali: (topic: RoadmapTopic) => void;
  /** The steps whose last mark could not be saved. */
  failedTitles?: string[];
  /** Rewrites the path, offered on one that lacks the how-to. */
  onUpdate: () => void;
  updating?: boolean;
  updateFailed?: boolean;
  /** Moves to the talking points, when the page has some. */
  onShowTalkingPoints?: () => void;
  /** Quiet page actions (notes, sources), at the top right of the track. */
  toolbar?: ReactNode;
}

/**
 * The preparation path (pistes roadmap-prochaine-etape, B): one straight line
 * down a grey track, from what the CV already brings to the interview. Two
 * priorities first, then a simulation, then the other steps. One stop is "to
 * do now": it is open, outlined, and holds the only filled button. The header
 * names it and leads to it: on a phone, or further down the path, it is below
 * the screen. Marking a step ready closes it and opens the next one. Nothing
 * is locked, and nothing scrolls sideways.
 */
export const RoadmapPath = ({
  applicationId,
  roadmap,
  interviewAt,
  simulationsDone,
  reviewing = false,
  onTopicChange,
  onAskTali,
  failedTitles = [],
  onUpdate,
  updating = false,
  updateFailed = false,
  onShowTalkingPoints,
  toolbar,
}: RoadmapPathProps) => {
  const { t } = useTranslation('app');
  const { topics, strengths } = roadmap;
  const { priorities, others } = splitSteps(topics);
  const position = currentPosition(topics, simulationsDone);
  const readyCount = topics.filter((topic) => topic.ready).length;
  const simulationIsNow = position.kind === 'simulation';
  const isNow = (topic: RoadmapTopic) =>
    position.kind === 'step' && position.title === topic.title;

  // The step to do now is open until the user says otherwise; the others are
  // closed until they do. Marking a step ready forgets that choice for it; one
  // to work on again, or whose mark failed, is open: its button is there.
  const [chosen, setChosen] = useState<Record<string, boolean>>({});

  // Verdicts can land while the user reads a step, and make another one the
  // step to do now. The one they were on stays open: closing it would take its
  // text away, and the focus with it.
  const nowTitle = position.kind === 'step' ? position.title : null;
  const practicedAt = lastPracticeDate(topics);
  const [before, setBefore] = useState({ nowTitle, practicedAt });
  if (before.nowTitle !== nowTitle || before.practicedAt !== practicedAt) {
    setBefore({ nowTitle, practicedAt });
    const { nowTitle: left } = before;
    if (left && left !== nowTitle && before.practicedAt !== practicedAt) {
      setChosen((was) => ({ [left]: true, ...was }));
    }
  }

  // The button that marks a step ready closes with it: the focus goes to what
  // to do next, or to the step's title when it was marked out of turn. It
  // waits for the mark to show: the page gets the new roadmap a moment later.
  const toggles = useRef(new Map<string, HTMLButtonElement>());
  const simulationRef = useRef<HTMLHeadingElement>(null);
  const progressRef = useRef<HTMLHeadingElement>(null);
  const refocus = useRef<{
    title: string;
    ready: boolean;
    wasNow: boolean;
  } | null>(null);
  const focusOn = (target: PathPosition, options?: FocusOptions) => {
    const element =
      target.kind === 'step'
        ? toggles.current.get(target.title)
        : target.kind === 'simulation'
          ? simulationRef.current
          : progressRef.current;
    element?.focus(options);
  };
  useEffect(() => {
    const asked = refocus.current;
    if (!asked) return;
    const marked = topics.find((topic) => topic.title === asked.title);
    if (marked?.ready !== asked.ready) return;
    refocus.current = null;
    focusOn(
      asked.wasNow && asked.ready
        ? currentPosition(topics, simulationsDone)
        : { kind: 'step', title: asked.title },
    );
  }, [topics, simulationsDone]);

  // Completing the path takes its button away: a focus lost with it goes to
  // the step to do now, which has just received its advice. The page does not
  // scroll: the AI takes a while, and the user may be reading further down.
  const incomplete = lacksGuidance(topics);
  const wasIncomplete = useRef(incomplete);
  useEffect(() => {
    if (
      wasIncomplete.current &&
      !incomplete &&
      document.activeElement === document.body
    ) {
      focusOn(currentPosition(topics, simulationsDone), {
        preventScroll: true,
      });
    }
    wasIncomplete.current = incomplete;
  }, [incomplete, topics, simulationsDone]);

  // The same button when completing failed: it was disabled meanwhile, which
  // drops the focus.
  const updateRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (updateFailed && document.activeElement === document.body) {
      updateRef.current?.focus({ preventScroll: true });
    }
  }, [updateFailed]);

  // A mark that failed: the page has moved on to the next stop, so it comes
  // back to the step that says so, unless the user left the path meanwhile.
  const trackRef = useRef<HTMLDivElement>(null);
  const firstFailed = failedTitles[0];
  useEffect(() => {
    const active = document.activeElement;
    if (
      firstFailed &&
      (active === document.body || trackRef.current?.contains(active))
    ) {
      toggles.current.get(firstFailed)?.focus();
    }
  }, [firstFailed]);

  const mark = (topic: RoadmapTopic, ready: boolean) => {
    refocus.current = { title: topic.title, ready, wasNow: isNow(topic) };
    setChosen((was) => {
      const rest = { ...was };
      delete rest[topic.title];
      return ready ? rest : { ...rest, [topic.title]: true };
    });
    onTopicChange({ title: topic.title, ready });
  };

  const renderSteps = (steps: RoadmapTopic[], from: number, label: string) =>
    steps.map((topic, index) => {
      const now = isNow(topic);
      const failed = failedTitles.includes(topic.title);
      const open = chosen[topic.title] ?? (now || failed);
      return (
        <Stop
          key={topic.title}
          label={index === 0 ? label : undefined}
          // A step a simulation contests is both: to do now, and still ready.
          tone={now ? 'now' : topic.ready ? 'done' : 'todo'}
          dot={topic.ready ? <CheckIcon size={16} /> : from + index + 1}
        >
          <RoadmapStep
            topic={topic}
            current={now}
            open={open}
            toggleRef={(node) => {
              if (node) toggles.current.set(topic.title, node);
              else toggles.current.delete(topic.title);
            }}
            onToggle={() =>
              setChosen((was) => ({ ...was, [topic.title]: !open }))
            }
            onReady={(ready) => mark(topic, ready)}
            onAskTali={() => onAskTali(topic)}
            error={failed ? t('roadmap.step.saveError') : undefined}
          />
        </Stop>
      );
    });

  return (
    <Track ref={trackRef}>
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <div className="flex min-w-0 flex-[1_1_16rem] flex-col gap-2">
          <h2
            ref={progressRef}
            tabIndex={-1}
            aria-live="polite"
            className="text-h6 text-text tabular-nums focus:outline-none"
          >
            {readyCount === 0
              ? t('roadmap.progressStart', { count: topics.length })
              : t('roadmap.progress', {
                  count: readyCount,
                  total: topics.length,
                })}
          </h2>
          <ReviewLine topics={topics} reviewing={reviewing} />
          {position.kind !== 'arrived' && (
            <button
              type="button"
              onClick={() => {
                if (position.kind === 'step') {
                  const { title } = position;
                  setChosen((was) => ({ ...was, [title]: true }));
                }
                focusOn(position);
              }}
              className="focus-ring rounded-button text-body-m text-accent-hover min-h-6 max-w-full cursor-pointer self-start text-left break-words underline underline-offset-[3px]"
            >
              {t('roadmap.next', {
                title: frenchSpacing(
                  position.kind === 'step'
                    ? position.title
                    : t('roadmap.simulation.title'),
                ),
              })}
            </button>
          )}
          <Progress topics={topics} position={position} />
        </div>
        {toolbar}
      </div>

      {incomplete && (
        <div className="border-border-strong rounded-card flex flex-wrap items-center justify-between gap-x-6 gap-y-3 border border-dashed px-4 py-3.5 sm:px-5">
          <div className="flex min-w-0 flex-[1_1_20rem] flex-col gap-1">
            <p className="text-body-m text-text max-w-[68ch]">
              {t('roadmap.update.text')}
            </p>
            {updateFailed && (
              <p role="alert" className="text-body-s text-error">
                {t('roadmap.regenerateError')}
              </p>
            )}
          </div>
          <Button
            ref={updateRef}
            variant="outlined"
            color="accent"
            className="border"
            loading={updating}
            onClick={onUpdate}
          >
            {t('roadmap.update.action')}
          </Button>
        </div>
      )}

      <ol data-testid="roadmap-path" className="flex flex-col gap-3">
        {strengths.length > 0 && (
          <Stop tone="done" dot={<CheckIcon size={16} />}>
            <StrengthsCard strengths={strengths} />
          </Stop>
        )}

        {renderSteps(
          priorities,
          0,
          t('roadmap.phase.first', { count: priorities.length }),
        )}

        <Stop
          label={t('roadmap.phase.simulation')}
          tone={simulationsDone > 0 ? 'done' : simulationIsNow ? 'now' : 'todo'}
          dot={
            simulationsDone > 0 ? (
              <CheckIcon size={16} />
            ) : (
              <SimulationIcon size={16} />
            )
          }
        >
          <div
            className={`bg-surface-card rounded-card flex flex-wrap items-center justify-between gap-x-6 gap-y-3 border px-4 py-3.5 sm:px-5 ${
              simulationIsNow ? 'border-accent' : 'border-transparent'
            }`}
          >
            <div className="flex min-w-0 flex-[1_1_18rem] flex-col gap-1">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <h3
                  ref={simulationRef}
                  tabIndex={-1}
                  className="text-h6 text-text focus:outline-none"
                >
                  {t('roadmap.simulation.title')}
                </h3>
                {simulationIsNow && <NowBadge />}
              </div>
              <p className="text-body-s text-text-weak max-w-[68ch]">
                {simulationsDone > 0
                  ? t('roadmap.simulation.done', { count: simulationsDone })
                  : t('roadmap.simulation.hint')}
              </p>
              {simulationsDone > 0 && (
                <Link
                  to="/applications/$applicationId/analytics"
                  params={{ applicationId }}
                  className="focus-ring rounded-button text-body-s text-accent-hover inline-flex min-h-6 items-center self-start underline underline-offset-[3px]"
                >
                  {t('roadmap.simulation.results')}
                </Link>
              )}
            </div>
            <Button
              asChild
              color="accent"
              variant={simulationIsNow ? 'contained' : 'outlined'}
              className={`w-full sm:w-auto ${simulationIsNow ? '' : 'border'}`}
            >
              <Link
                to="/applications/$applicationId/simulations"
                params={{ applicationId }}
              >
                {t('roadmap.startSimulation')}
              </Link>
            </Button>
          </div>
        </Stop>

        {renderSteps(others, priorities.length, t('roadmap.phase.others'))}

        <InterviewStop
          interviewAt={interviewAt}
          arrived={position.kind === 'arrived'}
        >
          {onShowTalkingPoints && (
            <button
              type="button"
              onClick={onShowTalkingPoints}
              className="focus-ring rounded-button text-body-s text-accent-hover inline-flex min-h-6 cursor-pointer items-center underline underline-offset-[3px]"
            >
              {t('roadmap.interview.talkingPoints')}
            </button>
          )}
        </InterviewStop>
      </ol>
    </Track>
  );
};

export default RoadmapPath;
