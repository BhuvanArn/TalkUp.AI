import { MatchGauge } from '@/components/atoms/match-gauge';
import type { ParseKeys } from 'i18next';
import { useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

interface RoadmapScoreCardProps {
  /** Match score 0-100. */
  score: number;
}

type Band = 'strong' | 'partial' | 'weak';

/** 70 and up reads as a strong match (green card, like the ring), 50-69 as
 * partial, below 50 as weak. Only "strong" is tinted: green means success. */
export const scoreBand = (score: number): Band =>
  score >= 70 ? 'strong' : score >= 50 ? 'partial' : 'weak';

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

  // Close on Escape (focus back on the button) or on a click outside.
  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsOpen(false);
        buttonRef.current?.focus();
      }
    };
    const onClick = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onClick);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('mousedown', onClick);
    };
  }, [isOpen]);

  return (
    <div
      ref={rootRef}
      data-testid="roadmap-score-card"
      data-band={band}
      className={`rounded-card relative flex w-full items-center gap-4 border px-5 py-4 sm:w-auto ${
        band === 'strong'
          ? 'border-success-weak bg-success-weaker'
          : 'border-border bg-surface'
      }`}
    >
      <MatchGauge score={score} size="md" />
      <div className="flex flex-col items-start gap-0.5">
        <p className="text-h6 text-text">{t(BAND_LABEL_KEYS[band])}</p>
        <button
          ref={buttonRef}
          type="button"
          aria-expanded={isOpen}
          aria-controls={panelId}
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
