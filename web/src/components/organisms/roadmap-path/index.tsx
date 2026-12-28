import { Button } from '@/components/atoms/button';
import { iconMap } from '@/components/atoms/icon/icon-map';
import { NowBadge, RoadmapStep } from '@/components/molecules/roadmap-step';
import { useLocale } from '@/hooks/i18n/useLocale';
import { PHONE_QUERY, useMediaQuery } from '@/hooks/ui/useMediaQuery';
import {
  type PathPosition,
  currentPosition,
  interviewCloseness,
  isToConfirm,
  isWeak,
  lacksGuidance,
  lastPracticeDate,
  lastReview,
  needsWork,
  splitSteps,
} from '@/services/applications/roadmap-path';
import type {
  Roadmap,
  RoadmapStrength,
  RoadmapTopic,
  RoadmapTopicChange,
} from '@/services/applications/types';
import { daysUntil } from '@/utils/date-input';
import { frenchSpacing } from '@/utils/frenchSpacing';
import { practiceDate } from '@/utils/practiceDate';
import { Link } from '@tanstack/react-router';
import { format } from 'date-fns';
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

/** A text link of the header. */
const HEADER_LINK =
  'focus-ring rounded-button text-body-m text-accent-hover min-h-6 max-w-full cursor-pointer self-start text-left break-words underline underline-offset-[3px]';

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
  // An unparsable date falls back to the "add the date" line: format() would
  // throw a RangeError and take the whole page down.
  const days = daysUntil(interviewAt);
  const when = () => {
    if (interviewAt === null || days === null) {
      return t('roadmap.interview.noDate');
    }
    if (days === 0) return t('roadmap.interview.today');
    return t(days < 0 ? 'roadmap.interview.past' : 'roadmap.interview.date', {
      date: format(new Date(interviewAt), 'EEEE d MMMM', {
        locale: dateFnsLocale,
      }),
    });
  };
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
          <p className="text-body-s text-text-weak">{when()}</p>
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
  isNow,
}: {
  topics: RoadmapTopic[];
  isNow: (topic: RoadmapTopic) => boolean;
}) => (
  <div aria-hidden="true" className="flex max-w-md gap-1">
    {topics.map((topic) => (
      <span
        key={topic.title}
        className={`h-1.5 flex-1 rounded-full ${
          topic.ready
            ? 'bg-success'
            : isNow(topic)
              ? 'bg-accent'
              : 'bg-border-strong'
        }`}
      />
    ))}
  </div>
);

/** Turns while the server reads a simulation; the words next to it say so. */
const Spinner = () => (
  <span
    aria-hidden="true"
    className="border-border-strong border-t-accent h-4.5 w-4.5 shrink-0 rounded-full border-2 motion-safe:animate-spin"
  />
);

/**
 * What the last simulation changed on the path, or that it is still being
 * read. The verdicts land while the user is on the page: they are announced,
 * so the live region stays there when it is empty.
 */
const ReviewLine = ({
  topics,
  reviewing,
  fruitless,
}: {
  topics: RoadmapTopic[];
  reviewing: boolean;
  /** Read while the user was here, it gave no verdict. */
  fruitless: boolean;
}) => {
  const { t } = useTranslation('app');
  const { intlLocale } = useLocale();
  const review = lastReview(topics);
  let text = '';
  if (reviewing) {
    text = t('roadmap.practice.pending');
  } else if (fruitless) {
    text = t('roadmap.practice.none');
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
    <div
      role="status"
      className={
        reviewing
          ? 'text-body-m text-text bg-surface-card rounded-card flex max-w-[68ch] items-center gap-3 px-4 py-3'
          : 'text-body-m text-text-weak empty:sr-only'
      }
    >
      {reviewing && <Spinner />}
      {text && <p>{text}</p>}
    </div>
  );
};

/**
 * What to do with the few days left, in the header (pistes
 * roadmap-entretien-proche, B): the essentials first, and the rest of the path
 * only as a possibility. It follows what is done and names the same thing as
 * "Now: …" under it: a step that went badly comes before the priorities, and
 * one that went well only waits for the user's word.
 */
const useNearHeader = ({
  topics,
  position,
  nowTopic,
  retrying,
  practiced,
  reviewing,
  days,
}: {
  topics: RoadmapTopic[];
  position: PathPosition;
  /** The step to do now, if it is one. */
  nowTopic?: RoadmapTopic;
  /** That step went badly, and is not a priority. */
  retrying: boolean;
  practiced: boolean;
  reviewing: boolean;
  days: number;
}): { title: string; advice: string } => {
  const { t } = useTranslation('app');
  const { priorities, others } = splitSteps(topics);
  const confirming = !!nowTopic && isToConfirm(nowTopic);
  const count = priorities.filter(needsWork).length;
  const failed = others.filter(isWeak).length;
  // Those the advice has not spoken of yet.
  const othersLeft = others.filter(
    (step) =>
      (needsWork(step) || isToConfirm(step)) &&
      !(retrying && isWeak(step)) &&
      !(confirming && step === nowTopic),
  ).length;

  const title = () => {
    if (retrying) return t('roadmap.near.retryTitle', { count: days });
    if (count > 0) return t('roadmap.near.startTitle', { count: days });
    if (confirming) return t('roadmap.near.confirmTitle', { count: days });
    if (reviewing) return t('roadmap.near.reviewTitle', { count: days });
    return position.kind === 'simulation'
      ? t('roadmap.near.simulationTitle', { count: days })
      : t('roadmap.near.doneTitle', { count: days });
  };
  const essentials = () => {
    if (retrying) {
      return count > 0
        ? t('roadmap.near.retryFirst', {
            count: failed,
            work: t('roadmap.near.thenPriorities', { count }),
          })
        : t('roadmap.near.retry', { count: failed });
    }
    if (count > 0) {
      const work = practiced
        ? t('roadmap.near.priorities', { count })
        : t('roadmap.near.prioritiesThenSimulation', { count });
      return confirming ? `${t('roadmap.near.confirm')} ${work}` : work;
    }
    if (confirming) return t('roadmap.near.confirm');
    if (reviewing) return t('roadmap.near.reviewing');
    return practiced
      ? t('roadmap.near.essentialsDone', { count: priorities.length })
      : t('roadmap.near.simulation', { count: priorities.length });
  };
  return {
    title: title(),
    advice:
      othersLeft > 0
        ? `${essentials()} ${t('roadmap.near.others', { count: othersLeft })}`
        : essentials(),
  };
};

interface RoadmapPathProps {
  applicationId: string;
  roadmap: Roadmap;
  /** ISO string or null: the last stop, and the header once it is close. */
  interviewAt: string | null;
  /** Simulations that took place for this application. */
  simulationsDone: number;
  /** The last simulation, while it is being matched to the steps. */
  reviewingId?: string;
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
  /** Quiet page actions (notes, sources), at the top right of the track; under
   * the path on a phone, where they would push it below the screen. */
  toolbar?: ReactNode;
}

/**
 * The preparation path (pistes roadmap-prochaine-etape, B): one straight line
 * down a grey track, from what the CV already brings to the interview. Two
 * priorities first, then a simulation, then the other steps. One stop is "to
 * do now": it is open, outlined, and holds the only filled button. The header
 * names it and leads to it: on a phone, or further down the path, it is below
 * the screen. Marking a step ready closes it and opens the next one. Nothing
 * is locked, and nothing scrolls sideways. In the last days the header speaks
 * of the time left; the path itself stays whole.
 */
export const RoadmapPath = ({
  applicationId,
  roadmap,
  interviewAt,
  simulationsDone: counted,
  reviewingId,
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
  const reviewing = !!reviewingId;
  // One being read, or that left a verdict, took place even when it does not
  // count yet: the page must not ask for the simulation it speaks of.
  const simulationsDone = Math.max(
    counted,
    reviewing || lastPracticeDate(topics) ? 1 : 0,
  );
  const position = currentPosition(topics, simulationsDone);
  const readyCount = topics.filter((topic) => topic.ready).length;
  const isPhone = useMediaQuery(PHONE_QUERY);

  const days = daysUntil(interviewAt);
  // Nothing to advise on without steps, nor once all is done, except on the
  // day: the talking points are still worth a last look.
  const close = topics.length > 0 ? interviewCloseness(days) : null;
  const closeness =
    position.kind === 'arrived' && close === 'near' && !reviewing
      ? null
      : close;
  const nowTopic =
    position.kind === 'step'
      ? topics.find(({ title }) => title === position.title)
      : undefined;
  const retrying = !!nowTopic && isWeak(nowTopic) && others.includes(nowTopic);
  const near = useNearHeader({
    topics,
    position,
    nowTopic,
    retrying,
    practiced: simulationsDone > 0,
    reviewing,
    days: days ?? 0,
  });
  // On the day, going over the talking points beats starting a step: no stop is
  // the one to do now, and they all wait closed.
  const rereadToday = closeness === 'today' && !!onShowTalkingPoints;
  const simulationIsNow = !rereadToday && position.kind === 'simulation';
  const isNow = (topic: RoadmapTopic) =>
    !rereadToday && position.kind === 'step' && position.title === topic.title;
  const today =
    !rereadToday && readyCount === 0
      ? // Nothing to go over: the only thing left is to start.
        {
          title: 'roadmap.near.todayStartTitle' as const,
          advice:
            nowTopic && isToConfirm(nowTopic)
              ? ('roadmap.near.confirm' as const)
              : ('roadmap.near.todayStart' as const),
        }
      : {
          title: 'roadmap.near.todayTitle' as const,
          advice: !rereadToday
            ? ('roadmap.near.todayNoPoints' as const)
            : strengths.length > 0
              ? ('roadmap.near.today' as const)
              : ('roadmap.near.todayNoStrengths' as const),
        };
  const progress =
    readyCount === 0
      ? t('roadmap.progressStart', { count: topics.length })
      : t('roadmap.progress', { count: readyCount, total: topics.length });
  const heading = () => {
    if (closeness === 'today') return t(today.title);
    if (closeness === 'near') return near.title;
    return progress;
  };

  // The step to do now is open until the user says otherwise; the others are
  // closed until they do. Marking a step ready forgets that choice for it; one
  // to work on again, or whose mark failed, is open: its button is there.
  const [chosen, setChosen] = useState<Record<string, boolean>>({});

  // The reading of a simulation can end while the user reads a step, and make
  // another stop the one to do now. The step they were on stays open: closing
  // it would take its text away, and the focus with it.
  const nowTitle =
    !rereadToday && position.kind === 'step' ? position.title : null;
  const practicedAt = lastPracticeDate(topics);
  const [before, setBefore] = useState({ nowTitle, practicedAt, reviewing });
  // The last simulation read while the user was here, to say so when no step
  // holds a verdict from it.
  const [readId, setReadId] = useState(reviewingId);
  if (
    before.nowTitle !== nowTitle ||
    before.practicedAt !== practicedAt ||
    before.reviewing !== reviewing
  ) {
    setBefore({ nowTitle, practicedAt, reviewing });
    const { nowTitle: left } = before;
    if (
      left &&
      left !== nowTitle &&
      (before.practicedAt !== practicedAt || before.reviewing !== reviewing)
    ) {
      setChosen((was) => ({ [left]: true, ...was }));
    }
    // Verdicts that change outside a reading come from another simulation or
    // another roadmap: that one is no longer the news.
    if (before.practicedAt !== practicedAt && !before.reviewing && !reviewing) {
      setReadId(undefined);
    }
  }

  if (reviewingId && reviewingId !== readId) setReadId(reviewingId);
  const fruitless =
    !reviewing &&
    !!readId &&
    !topics.some(({ practice }) => practice?.interview_id === readId);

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
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        <div className="flex min-w-0 flex-[1_1_16rem] flex-col gap-2">
          <h2
            ref={progressRef}
            tabIndex={-1}
            aria-live={closeness ? undefined : 'polite'}
            className="text-h6 text-text tabular-nums focus:outline-none"
          >
            {heading()}
          </h2>
          {closeness && (
            <p className="text-body-m text-text-weak max-w-[68ch]">
              {closeness === 'near' ? near.advice : t(today.advice)}
            </p>
          )}
          <ReviewLine
            topics={topics}
            reviewing={reviewing}
            fruitless={fruitless}
          />
          {rereadToday && (
            <button
              type="button"
              onClick={onShowTalkingPoints}
              className={HEADER_LINK}
            >
              {t('roadmap.interview.talkingPoints')}
            </button>
          )}
          {position.kind !== 'arrived' && !rereadToday && (
            <button
              type="button"
              onClick={() => {
                if (position.kind === 'step') {
                  const { title } = position;
                  setChosen((was) => ({ ...was, [title]: true }));
                }
                focusOn(position);
              }}
              className={HEADER_LINK}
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
          <Progress topics={topics} isNow={isNow} />
          {/* The segments are drawn only: the count stays in words. */}
          {closeness && (
            <p
              aria-live="polite"
              className="text-body-s text-text-weak tabular-nums"
            >
              {progress}
            </p>
          )}
        </div>
        {!isPhone && toolbar}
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
                {reviewing
                  ? t('roadmap.simulation.reviewing')
                  : simulationsDone > 0
                    ? t('roadmap.simulation.done', { count: simulationsDone })
                    : t('roadmap.simulation.hint')}
              </p>
              {counted > 0 && (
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

        {renderSteps(
          others,
          priorities.length,
          // Not "if you have time" over a failed step to do now.
          t(
            closeness && (!retrying || rereadToday)
              ? 'roadmap.phase.othersIfTime'
              : 'roadmap.phase.others',
          ),
        )}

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
      {isPhone && toolbar}
    </Track>
  );
};

export default RoadmapPath;
