import { Highlight } from '@/components/atoms/highlight';
import type { Application } from '@/services/applications/types';
import { applicationName, applicationSubtitle } from '@/utils/applicationName';
import { useTranslation } from 'react-i18next';

interface ApplicationIdentityProps {
  application: Application;
  /** Search to mark in the name and subtitle. */
  highlight?: string;
}

/**
 * Who an application is with: the company's monogram, its name, then the role
 * and place. Shared by the board card and the next-step card, so both read the
 * same. Lay it out inside a flex row: the monogram keeps its size, the name
 * takes up to two lines, the role is cut on one.
 */
export const ApplicationIdentity = ({
  application,
  highlight,
}: ApplicationIdentityProps) => {
  const { t } = useTranslation('app');

  return (
    <>
      <span
        aria-hidden="true"
        className="bg-surface-card text-primary text-body-s-strong font-display flex h-8 w-8 shrink-0 items-center justify-center rounded-lg"
      >
        {(application.companyName ?? '?').charAt(0).toUpperCase()}
      </span>
      <span className="min-w-0 flex-1">
        <span className="text-body-m text-text font-display line-clamp-2 font-bold break-words">
          <Highlight
            text={
              applicationName(application) ??
              t('applications.card.unknownCompany')
            }
            query={highlight}
          />
        </span>
        <span className="text-body-s text-text-idle block truncate">
          <Highlight
            text={applicationSubtitle(
              application,
              t('applications.card.unknownRole'),
            )}
            query={highlight}
          />
        </span>
      </span>
    </>
  );
};

export default ApplicationIdentity;
