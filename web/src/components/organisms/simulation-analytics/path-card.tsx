import { Button } from '@/components/atoms/button';
import { useRoadmap } from '@/services/applications/hooks';
import type { SimulationSummary } from '@/services/applications/types';
import { frenchSpacing } from '@/utils/frenchSpacing';
import { Link } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';

/**
 * Where the simulation leads: the steps of the preparation path it touched,
 * with how each went, and the way there. Nothing when it touched none, or when
 * a later simulation has replaced what this one showed.
 */
export function PathCard({
  applicationId,
  simulation,
}: {
  applicationId: string;
  simulation: SimulationSummary;
}) {
  const { t } = useTranslation('app');
  const { data: roadmap } = useRoadmap(applicationId);
  const steps = (roadmap?.topics ?? []).filter(
    ({ practice }) => practice?.interview_id === simulation.interviewId,
  );
  const pending = Boolean(simulation.pathReviewPending);
  // The live region is there before its text, or it would not be announced.
  return (
    <>
      <p
        role="status"
        className={
          pending
            ? 'text-body-m text-text-weak border-border rounded-card border border-dashed px-5 py-3'
            : 'sr-only'
        }
      >
        {pending
          ? t('simulationAnalytics.path.pending')
          : steps.length > 0 && t('simulationAnalytics.path.updated')}
      </p>
      {!pending && steps.length > 0 && (
        <section
          aria-labelledby="analytics-path"
          className="border-border bg-background rounded-card flex flex-col items-start gap-3 border px-5 py-4"
        >
          <h2 id="analytics-path" className="text-h6 text-text">
            {t('simulationAnalytics.path.title')}
          </h2>
          <ul className="flex w-full flex-col gap-3">
            {steps.map(({ title, practice }) => (
              <li key={title}>
                <p className="flex flex-wrap items-baseline gap-x-3">
                  <span className="text-body-m text-text min-w-0 font-semibold break-words">
                    {frenchSpacing(title)}
                  </span>
                  <span
                    className={`text-body-s ${
                      practice?.verdict === 'solid'
                        ? 'text-success-active'
                        : 'text-warning-active'
                    }`}
                  >
                    {practice?.verdict === 'solid'
                      ? t('simulationAnalytics.path.solid')
                      : t('simulationAnalytics.path.toImprove')}
                  </span>
                </p>
                <p className="text-body-m text-text-weak max-w-[68ch]">
                  {frenchSpacing(practice?.feedback ?? '')}
                </p>
              </li>
            ))}
          </ul>
          <Button asChild color="accent">
            <Link
              to="/applications/$applicationId/roadmap"
              params={{ applicationId }}
            >
              {t('simulationAnalytics.path.open')}
            </Link>
          </Button>
        </section>
      )}
    </>
  );
}
