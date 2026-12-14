import { iconMap } from '@/components/atoms/icon/icon-map';
import { useLocale } from '@/hooks/i18n/useLocale';
import type { SimulationAnalysis } from '@/services/applications/types';
import { useTranslation } from 'react-i18next';

const CaretIcon = iconMap['caret-down'];

export function ScoreCard({
  analysis,
  firstScore,
  applicationName,
}: {
  analysis: SimulationAnalysis;
  /** Score of the oldest scored simulation; null when this one is it. */
  firstScore: number | null;
  applicationName: string | null;
}) {
  const { t } = useTranslation('app');
  const { intlLocale } = useLocale();

  const difference =
    firstScore === null ? null : analysis.overallScore - firstScore;
  const delta = new Intl.NumberFormat(intlLocale, {
    signDisplay: 'always',
  }).format(difference ?? 0);
  const comparison =
    difference === null
      ? null
      : difference === 0
        ? t('simulationAnalytics.score.sameAsFirst')
        : applicationName
          ? t('simulationAnalytics.score.sinceFirstFor', {
              delta,
              name: applicationName,
            })
          : t('simulationAnalytics.score.sinceFirst', { delta });

  const bars = [
    ['simulationAnalytics.score.clarity', analysis.clarityScore],
    ['simulationAnalytics.score.politeness', analysis.politenessScore],
    ['simulationAnalytics.score.vocabulary', analysis.vocabularyScore],
  ] as const;

  return (
    <section className="border-border bg-background rounded-card border p-4">
      <h2 className="text-h6 text-text">
        {t('simulationAnalytics.score.title')}
      </h2>
      <p className="text-h2 text-text mt-1 tabular-nums">
        {analysis.overallScore}
        <span className="text-body-l text-text-weaker">
          {t('simulationAnalytics.score.outOf')}
        </span>
      </p>
      {comparison && <p className="text-body-s text-text-weak">{comparison}</p>}
      <ul className="mt-3 flex flex-col gap-3">
        {bars.map(([key, value]) => (
          <li key={key} className="text-body-m">
            <p className="text-text flex justify-between gap-2">
              <span>{t(key)}</span>
              <span className="tabular-nums">{value}</span>
            </p>
            <div
              aria-hidden="true"
              className="bg-surface-raised mt-1 h-2 overflow-hidden rounded-full"
            >
              <div
                className="bg-accent h-full rounded-full"
                style={{ width: `${value}%` }}
              />
            </div>
          </li>
        ))}
      </ul>
      <details className="group mt-3">
        <summary className="focus-ring text-body-m text-text-link rounded-button flex min-h-8 cursor-pointer list-none items-center gap-1 [&::-webkit-details-marker]:hidden">
          {t('simulationAnalytics.score.what')}
          <CaretIcon
            size={16}
            aria-hidden="true"
            className="shrink-0 group-open:rotate-180"
          />
        </summary>
        <p className="text-body-m text-text-weak mt-1">
          {t('simulationAnalytics.score.whatBody')}
        </p>
      </details>
    </section>
  );
}
