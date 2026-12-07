import { useLocale } from '@/hooks/i18n/useLocale';
import { formatPercent } from '@/utils/formatPercent';
import { useTranslation } from 'react-i18next';

interface MatchGaugeProps {
  /** Match score 0-100; clamped defensively. */
  score: number;
  /** `lg` 80 px (landing mock), `md` 64 px (roadmap score card). */
  size?: 'md' | 'lg';
}

/** Share of the ring drawn at 0 % so an empty score still reads as "fills up"
 * (Figma R1, ring 206:200 / 206:207). */
const STARTER_STUB = 8;

/** From this score the ring (and the roadmap score card) turns success green. */
export const STRONG_MATCH_SCORE = 70;

const SIZES = {
  // `viewBox` is fixed at 80; the stroke scales with the box.
  lg: { box: 'h-20 w-20', label: 'text-h6' },
  md: { box: 'h-16 w-16', label: 'text-button-m font-semibold' },
} as const;

/**
 * Score ring: success ring at >= 70, accent below, quiet track. At 0 % a short
 * starter stub in a neutral tone keeps the ring from looking empty. Token-only
 * colors, so it theme-flips. The percentage stays inside the ring in French
 * too ("74 %" with a no-break space).
 */
export const MatchGauge = ({ score, size = 'lg' }: MatchGaugeProps) => {
  const { t } = useTranslation('app');
  const { intlLocale } = useLocale();
  const radius = 30;
  const circumference = 2 * Math.PI * radius;
  const normalized = Math.round(Math.min(100, Math.max(0, score)));
  const isEmpty = normalized === 0;
  const drawn = isEmpty ? STARTER_STUB : normalized;
  const strokeDashoffset = circumference - (drawn / 100) * circumference;
  const ringColor = isEmpty
    ? 'text-text-weakest'
    : normalized >= STRONG_MATCH_SCORE
      ? 'text-success'
      : 'text-accent';
  const { box, label } = SIZES[size];

  return (
    <div className="relative flex shrink-0 items-center justify-center">
      <svg
        className={`${box} -rotate-90 transform ${ringColor}`}
        viewBox="0 0 80 80"
        role="img"
        aria-label={t('roadmap.score.value', {
          score: normalized,
        })}
      >
        <circle
          className="text-border-strong"
          strokeWidth="8"
          stroke="currentColor"
          fill="transparent"
          r={radius}
          cx="40"
          cy="40"
        />
        <circle
          strokeWidth="8"
          strokeDasharray={circumference}
          strokeDashoffset={strokeDashoffset}
          strokeLinecap="round"
          stroke="currentColor"
          fill="transparent"
          r={radius}
          cx="40"
          cy="40"
        />
      </svg>
      <p
        className={`${label} text-text absolute whitespace-nowrap tabular-nums`}
      >
        {formatPercent(normalized, intlLocale)}
      </p>
    </div>
  );
};

export default MatchGauge;
