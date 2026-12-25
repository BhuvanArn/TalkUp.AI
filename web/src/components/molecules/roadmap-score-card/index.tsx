import { MatchGauge } from '@/components/atoms/match-gauge';
import { PATH_WRITING_SECONDS } from '@/config/analysis-wait';
import { GOOD_SCORE } from '@/config/score';
import { useDismiss } from '@/hooks/ui/useDismiss';
import { useWaitStage } from '@/hooks/ui/useWaitStage';
import type { ParseKeys } from 'i18next';
import { useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

interface RoadmapScoreCardProps {
  /** Match score 0-100, or null while the AI is still computing it. */
  score: number | null;
  /** When the AI began (ms), if it is known to be working: the card then says
   * about how long is left. Not set while a finished path is only loading. */
  waitingSince?: number | null;
}

type Band = 'strong' | 'partial' | 'weak';
type LabelKey = Band | 'loading' | 'about' | 'soon' | 'late';

/** Rounded like the ring, so the card and the ring always agree: 70 and up
 * reads as a strong match (green card, green ring), 50-69 as partial, below
 * 50 as weak. Only "strong" is tinted: green means success. */
export const scoreBand = (score: number): Band => {
  const rounded = Math.round(score);
  if (rounded >= GOOD_SCORE) return 'strong';
  return rounded >= 50 ? 'partial' : 'weak';
};

const LABEL_KEYS = {
  strong: 'roadmap.score.strong',
  partial: 'roadmap.score.partial',
  weak: 'roadmap.score.weak',
  loading: 'roadmap.score.loading',
  about: 'wait.about',
  soon: 'wait.soon',
  late: 'wait.late',
} as const satisfies Record<LabelKey, ParseKeys<'app'>>;

/** Same box and stroke as the `md` MatchGauge: a quarter arc turning on the
 * track while the score is computed. Still under reduced motion. */
const LoadingRing = () => (
  <svg
    aria-hidden="true"
    className="text-accent h-16 w-16 shrink-0 motion-safe:animate-spin"
    viewBox="0 0 80 80"
  >
    <circle
      className="text-border-strong"
      strokeWidth="8"
      stroke="currentColor"
      fill="transparent"
      r="30"
      cx="40"
      cy="40"
    />
    <circle
      strokeWidth="8"
      strokeDasharray={`${0.25 * 2 * Math.PI * 30} ${2 * Math.PI * 30}`}
      strokeLinecap="round"
      stroke="currentColor"
      fill="transparent"
      r="30"
      cx="40"
      cy="40"
    />
  </svg>
);

/**
 * Headline metric of the roadmap (Figma R1): the match score in its own card,
 * top right of the header, with a "How is it calculated?" disclosure that
 * says what the number is and is not. While the score is computed, the ring
 * turns and the card says about how long is left, at the same size as the
 * finished card. On a phone it is one line, without a box: the path must start
 * on the first screen.
 */
export const RoadmapScoreCard = ({
  score,
  waitingSince = null,
}: RoadmapScoreCardProps) => {
  const { t } = useTranslation('app');
  const [isOpen, setIsOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const panelId = useId();
  const isLoading = score === null;
  const stage = useWaitStage(
    isLoading ? waitingSince : null,
    PATH_WRITING_SECONDS,
  );
  const isLate = stage === 'late';
  const loadingLabel = typeof stage === 'number' ? 'about' : stage;
  const label: LabelKey = isLoading
    ? (loadingLabel ?? 'loading')
    : scoreBand(score);
  const seconds = typeof stage === 'number' ? stage : PATH_WRITING_SECONDS;

  // Escape listens on the whole page: give focus back to the button only if it
  // was still in this card (or dropped to the page), never take it from
  // another control the user moved on to.
  useDismiss(rootRef, isOpen, (cause) => {
    setIsOpen(false);
    const active = document.activeElement;
    if (
      cause === 'escape' &&
      (!active || active === document.body || rootRef.current?.contains(active))
    ) {
      buttonRef.current?.focus();
    }
  });

  return (
    <div
      ref={rootRef}
      data-testid="roadmap-score-card"
      className={`rounded-card relative flex w-full items-center gap-4 border px-5 py-4 max-md:border-0 max-md:bg-transparent max-md:p-0 sm:w-auto ${
        label === 'strong'
          ? 'border-success-weak bg-success-weaker'
          : 'border-border bg-surface'
      }`}
    >
      {isLoading ? <LoadingRing /> : <MatchGauge score={score} size="md" />}
      <div className="flex flex-col items-start gap-0.5">
        {/* All labels share one grid cell: the card always takes the width of
            the longest one, so the ring does not move when the score changes
            band or arrives. Only the current label is visible and read out. */}
        <p className="text-h6 text-text grid font-semibold">
          {(Object.keys(LABEL_KEYS) as LabelKey[]).map((key) => (
            <span
              key={key}
              aria-hidden={key === label ? undefined : true}
              className={`[grid-area:1/1] ${key === label ? '' : 'invisible'}`}
            >
              {t(LABEL_KEYS[key], { seconds })}
            </span>
          ))}
        </p>
        {/* Same trick for the second line: the hint and the link keep one
            width, whichever shows. */}
        <div className="grid">
          {[false, true].map((late) => {
            const shown = isLoading && late === isLate;
            return (
              <span
                key={String(late)}
                aria-hidden={shown ? undefined : true}
                className={`text-body-s text-text-weak inline-flex min-h-6 items-center [grid-area:1/1] ${
                  shown ? '' : 'invisible'
                }`}
              >
                {t(
                  late ? 'roadmap.score.lateHint' : 'roadmap.score.loadingHint',
                )}
              </span>
            );
          })}
          {/* The seconds going down are not announced, only a long wait. */}
          <span aria-live="polite" className="sr-only">
            {isLate && `${t('wait.late')}. ${t('roadmap.score.lateHint')}`}
          </span>
          {isLoading ? (
            <span
              aria-hidden="true"
              className="text-body-s invisible inline-flex min-h-6 items-center [grid-area:1/1]"
            >
              {t('roadmap.score.how')}
            </span>
          ) : (
            <button
              ref={buttonRef}
              type="button"
              aria-expanded={isOpen}
              aria-controls={isOpen ? panelId : undefined}
              onClick={() => setIsOpen((open) => !open)}
              className="text-body-s text-accent-hover focus-ring inline-flex min-h-6 cursor-pointer items-center justify-self-start rounded-sm underline underline-offset-[3px] [grid-area:1/1]"
            >
              {t('roadmap.score.how')}
            </button>
          )}
        </div>
      </div>
      {isOpen && !isLoading && (
        <div
          id={panelId}
          role="region"
          aria-label={t('roadmap.score.how')}
          className="border-border bg-background rounded-card absolute top-[calc(100%+8px)] right-0 z-30 w-[min(20rem,80vw)] border p-4 shadow-lg"
        >
          <p className="text-body-m text-text font-semibold">
            {t('roadmap.score.how')}
          </p>
          <p className="text-body-s text-text-weak mt-2">
            {t('roadmap.score.explanation')}
          </p>
        </div>
      )}
    </div>
  );
};

export default RoadmapScoreCard;
