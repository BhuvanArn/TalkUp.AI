import { badgeVariants } from '@/components/atoms/badge/variants';
import type { SimulationStatus } from '@/services/applications/types';
import { useTranslation } from 'react-i18next';

/**
 * Marks a simulation that did not reach its end. A `span`, not the `Badge`
 * atom's `div`: it also sits inside the buttons of the list.
 */
export function InterruptedBadge({ status }: { status: SimulationStatus }) {
  const { t } = useTranslation('app');
  if (status === 'completed') return null;
  return (
    <span className={badgeVariants({ color: 'neutral' })}>
      {t('simulationAnalytics.interrupted')}
    </span>
  );
}
