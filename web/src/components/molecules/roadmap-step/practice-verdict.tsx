import { useLocale } from '@/hooks/i18n/useLocale';
import type { RoadmapPractice } from '@/services/applications/types';
import { frenchSpacing } from '@/utils/frenchSpacing';
import { practiceDate } from '@/utils/practiceDate';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

/**
 * What the last simulation showed on a step: the verdict and its date, the
 * candidate's own words it rests on, and one thing to keep or to change.
 */
export const PracticeVerdict = ({
  practice,
  children,
}: {
  practice: RoadmapPractice;
  children?: ReactNode;
}) => {
  const { t } = useTranslation('app');
  const { intlLocale } = useLocale();
  const solid = practice.verdict === 'solid';
  return (
    <div
      className={`rounded-button flex max-w-[68ch] flex-col gap-3 p-4 ${
        solid ? 'bg-success-weaker' : 'bg-warning-weaker'
      }`}
    >
      <h4
        className={`text-body-m font-semibold ${
          solid ? 'text-success-active' : 'text-warning-active'
        }`}
      >
        {t(solid ? 'roadmap.practice.solid' : 'roadmap.practice.toImprove', {
          date: practiceDate(practice.date, intlLocale),
        })}
      </h4>
      <p className="text-body-m text-text-weak [overflow-wrap:anywhere]">
        {t('roadmap.practice.said', { quote: practice.quote })}
      </p>
      <p className="text-body-m text-text">
        {frenchSpacing(practice.feedback)}
      </p>
      {children}
    </div>
  );
};
