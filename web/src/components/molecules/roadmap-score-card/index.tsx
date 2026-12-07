import { MatchGauge, STRONG_MATCH_SCORE } from '@/components/atoms/match-gauge';
import { useDismiss } from '@/hooks/ui/useDismiss';
import type { ParseKeys } from 'i18next';
import { useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

interface RoadmapScoreCardProps {
  /** Match score 0-100. */
  score: number;
}

type Band = 'strong' | 'partial' | 'weak';

/** Rounded like the ring, so the card and the ring always agree: 70 and up
 * reads as a strong match (green card, green ring), 50-69 as partial, below
 * 50 as weak. Only "strong" is tinted: green means success. */
export const scoreBand = (score: number): Band => {
  const rounded = Math.round(score);
  if (rounded >= STRONG_MATCH_SCORE) return 'strong';
  return rounded >= 50 ? 'partial' : 'weak';
};

const BAND_LABEL_KEYS = {
  strong: 'roadmap.score.strong',
  partial: 'roadmap.score.partial',
  weak: 'roadmap.score.weak',
} as const satisfies Record<Band, ParseKeys<'app'>>;

/**
 * Headline metric of the roadmap (Figma R1): the match score in its own card,
 * top right of the header, with a "How is it calculated?" disclosure that
 * says what the number is and is not.
 */
export const RoadmapScoreCard = ({ score }: RoadmapScoreCardProps) => {
  const { t } = useTranslation('app');
  const [isOpen, setIsOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const panelId = useId();
  const band = scoreBand(score);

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
      className={`rounded-card relative flex w-full items-center gap-4 border px-5 py-4 sm:w-auto ${
        band === 'strong'
          ? 'border-success-weak bg-success-weaker'
          : 'border-border bg-surface'
      }`}
    >
      <MatchGauge score={score} size="md" />
      <div className="flex flex-col items-start gap-0.5">
        {/* The three labels share one grid cell: the card always takes the
            width of the longest one, so the ring does not move when the score
            changes band. Only the current label is visible and read out. */}
        <p className="text-h6 text-text grid font-semibold">
          {(Object.keys(BAND_LABEL_KEYS) as Band[]).map((key) => (
            <span
              key={key}
              aria-hidden={key === band ? undefined : true}
              className={`[grid-area:1/1] ${key === band ? '' : 'invisible'}`}
            >
              {t(BAND_LABEL_KEYS[key])}
            </span>
          ))}
        </p>
        <button
          ref={buttonRef}
          type="button"
          aria-expanded={isOpen}
          aria-controls={isOpen ? panelId : undefined}
          onClick={() => setIsOpen((open) => !open)}
          className="text-body-s text-accent-hover focus-ring inline-flex min-h-6 cursor-pointer items-center rounded-sm underline underline-offset-[3px]"
        >
          {t('roadmap.score.how')}
        </button>
      </div>
      {isOpen && (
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
