import {
  TRACK_STEPS,
  type TrackStep,
  stepOf,
} from '@/services/applications/next-step';
import type { ApplicationStatus } from '@/services/applications/types';
import type { ParseKeys } from 'i18next';
import { type KeyboardEvent, useRef } from 'react';
import { useTranslation } from 'react-i18next';

export const STEP_LABEL_KEYS = {
  sent: 'applications.track.steps.sent',
  interview: 'applications.track.steps.interview',
  answer: 'applications.track.steps.answer',
} as const satisfies Record<TrackStep, ParseKeys<'app'>>;

interface ApplicationTrackProps {
  /** Applications per step. */
  counts: Record<TrackStep, number>;
  /** Accepted and rejected, told apart under the answer step. */
  answers: { accepted: number; rejected: number };
  active: TrackStep;
  onChange: (step: TrackStep) => void;
  /** Ids of the tabs and of the panel they control. */
  baseId: string;
  panelId: string;
  /** Stuck under the top bar: smaller nodes, no answer detail. */
  compact?: boolean;
}

/**
 * The path of an application on a phone (pistes m1-mobile-bis, B): sent,
 * interview, answer, as three nodes on one line. Each node is a tab that shows
 * its applications; the line fills up to the chosen one. WAI-ARIA tabs: the
 * arrows, Home and End move between steps.
 */
export const ApplicationTrack = ({
  counts,
  answers,
  active,
  onChange,
  baseId,
  panelId,
  compact = false,
}: ApplicationTrackProps) => {
  const { t } = useTranslation('app');
  const tabRefs = useRef<Partial<Record<TrackStep, HTMLButtonElement>>>({});
  const activeIndex = TRACK_STEPS.indexOf(active);

  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    const last = TRACK_STEPS.length - 1;
    const next = {
      ArrowRight: activeIndex === last ? 0 : activeIndex + 1,
      ArrowLeft: activeIndex === 0 ? last : activeIndex - 1,
      Home: 0,
      End: last,
    }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    const step = TRACK_STEPS[next];
    onChange(step);
    tabRefs.current[step]?.focus();
  };

  // One line each: side by side they overflow a third of a phone in French.
  const answerDetail = [
    answers.accepted > 0 &&
      t('applications.track.accepted', { count: answers.accepted }),
    answers.rejected > 0 &&
      t('applications.track.rejected', { count: answers.rejected }),
  ].filter((line): line is string => Boolean(line));

  return (
    <div
      role="tablist"
      aria-label={t('applications.track.label')}
      className={`relative grid grid-cols-3 transition-[padding] duration-240 ease-out motion-reduce:transition-none ${
        compact ? 'py-2' : 'pt-1'
      }`}
    >
      {/* The line runs from the first node's centre to the last one's; its
          accent part grows to the chosen node. Both sit at the nodes' centre
          (22 px down in either size). */}
      <span
        aria-hidden="true"
        className="bg-border-strong absolute top-[21px] right-[16.667%] left-[16.667%] h-0.5"
      />
      <span
        aria-hidden="true"
        style={{ transform: `scaleX(${activeIndex / 2})` }}
        className="bg-accent absolute top-[21px] left-[16.667%] h-0.5 w-[66.667%] origin-left transition-transform duration-300 ease-out motion-reduce:transition-none"
      />
      {TRACK_STEPS.map((step) => {
        const selected = step === active;
        return (
          <button
            key={step}
            ref={(node) => {
              if (node) tabRefs.current[step] = node;
            }}
            type="button"
            role="tab"
            id={`${baseId}-tab-${step}`}
            aria-selected={selected}
            aria-controls={panelId}
            tabIndex={selected ? 0 : -1}
            onClick={() => onChange(step)}
            onKeyDown={onKeyDown}
            className={`group focus-ring relative flex min-w-0 cursor-pointer flex-col items-center rounded-button ${
              compact ? 'gap-0.5' : 'min-h-16 gap-1'
            }`}
          >
            <span
              // Keyed on the choice, so the pop replays on every new step.
              key={selected ? 'on' : 'off'}
              aria-hidden="true"
              className={`font-display flex items-center justify-center rounded-full border-2 font-bold tabular-nums transition-[width,height,background-color,border-color,color] duration-240 ease-out motion-reduce:transition-none ${
                compact ? 'text-button-s h-7 w-7' : 'text-button-l h-9 w-9'
              } ${
                selected
                  ? 'bg-accent border-accent text-on-accent motion-safe:animate-[track-pop_320ms_ease-out]'
                  : 'bg-surface-card border-border-strong text-text group-hover:border-border-hover'
              }`}
            >
              {counts[step]}
            </span>
            <span
              className={`text-button-s max-w-full truncate ${
                selected ? 'text-active font-semibold' : 'text-text-weaker'
              }`}
            >
              {t(STEP_LABEL_KEYS[step])}
            </span>
            {step === 'answer' && !compact && answerDetail.length > 0 && (
              <span className="text-body-s text-text-weaker -mt-1 flex max-w-full flex-col items-center">
                {answerDetail.map((line) => (
                  <span key={line} className="max-w-full truncate">
                    {line}
                  </span>
                ))}
              </span>
            )}
            <span className="sr-only">
              {t('applications.board.tabCount', { count: counts[step] })}
            </span>
          </button>
        );
      })}
    </div>
  );
};

/** Last dot of the mini track: the answer, in its status colour. */
const ANSWER_DOT_CLASS: Partial<Record<ApplicationStatus, string>> = {
  accepted: 'bg-success border-success',
  rejected: 'bg-error border-error',
};

/**
 * The same path, small, on a card: one dot per step, filled up to where the
 * application is. A reached answer takes its status colour.
 */
export const MiniTrack = ({ status }: { status: ApplicationStatus }) => {
  const { t } = useTranslation('app');
  const step = stepOf(status);
  const reached = TRACK_STEPS.indexOf(step);

  return (
    <span
      role="img"
      aria-label={t('applications.track.position', {
        step: reached + 1,
        total: TRACK_STEPS.length,
        label: t(STEP_LABEL_KEYS[step]),
      })}
      className="flex shrink-0 items-center"
    >
      {TRACK_STEPS.map((dot, index) => (
        <span key={dot} className="flex items-center">
          {index > 0 && (
            <span
              aria-hidden="true"
              className={`h-0.5 w-2.5 ${
                index <= reached ? 'bg-accent' : 'bg-border-strong'
              }`}
            />
          )}
          <span
            aria-hidden="true"
            className={`h-2 w-2 rounded-full border-[1.5px] ${
              index > reached
                ? 'bg-surface-card border-border-strong'
                : index === 2
                  ? (ANSWER_DOT_CLASS[status] ?? 'bg-accent border-accent')
                  : 'bg-accent border-accent'
            }`}
          />
        </span>
      ))}
    </span>
  );
};
