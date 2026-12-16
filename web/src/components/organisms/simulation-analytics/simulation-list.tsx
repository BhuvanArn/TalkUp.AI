import { getRecruiterPersona } from '@/config/recruiter-personas';
import { useLocale } from '@/hooks/i18n/useLocale';
import type { SimulationSummary } from '@/services/applications/types';
import { cn } from '@/utils/cn';
import { useTranslation } from 'react-i18next';

import { listDates } from './format';
import { InterruptedBadge } from './interrupted-badge';

export function SimulationList({
  simulations,
  selectedId,
  onSelect,
}: {
  simulations: SimulationSummary[];
  selectedId: string;
  onSelect: (interviewId: string) => void;
}) {
  const { t } = useTranslation('app');
  const { intlLocale } = useLocale();
  const dates = listDates(simulations, intlLocale);

  return (
    <section className="border-border bg-background rounded-card border p-4">
      <h2 className="text-h6 text-text">
        {t('simulationAnalytics.history.title', { count: simulations.length })}
      </h2>
      <ul className="mt-2 flex flex-col">
        {simulations.map((item) => {
          const selected = item.interviewId === selectedId;
          return (
            <li key={item.interviewId}>
              <button
                type="button"
                aria-current={selected ? 'true' : undefined}
                onClick={() => onSelect(item.interviewId)}
                className={cn(
                  'focus-ring text-body-m rounded-button flex min-h-11 w-full cursor-pointer items-center justify-between gap-3 px-2 text-left tabular-nums lg:min-h-10',
                  selected
                    ? 'bg-surface-raised text-text font-semibold'
                    : 'text-text-weak hover:bg-surface-raised',
                )}
              >
                <span className="flex flex-wrap items-center gap-x-2 gap-y-1 py-1">
                  {t('simulationAnalytics.history.item', {
                    date: dates.get(item.interviewId),
                    // First name only: the column is narrow.
                    name: getRecruiterPersona(item.personaId).name.split(
                      ' ',
                    )[0],
                  })}
                  <InterruptedBadge status={item.status} />
                </span>
                <span className="shrink-0">
                  {item.analysis ? (
                    item.analysis.overallScore
                  ) : (
                    <span className="text-text-weaker">
                      {t('simulationAnalytics.history.noScore')}
                    </span>
                  )}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
