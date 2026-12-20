import { Button } from '@/components/atoms/button';
import { iconMap } from '@/components/atoms/icon/icon-map';
import { useLocale } from '@/hooks/i18n/useLocale';
import type { NextStep } from '@/services/applications/next-step';
import { applicationName, applicationSubtitle } from '@/utils/applicationName';
import { format } from 'date-fns/format';
import { useId } from 'react';
import { useTranslation } from 'react-i18next';

const CalendarIcon = iconMap.schedule;
const SentIcon = iconMap.send;

/** French weekdays come lower case; the line starts with one. */
const capitalize = (text: string) =>
  text.charAt(0).toUpperCase() + text.slice(1);

interface NextStepCardProps {
  step: NextStep;
  onOpen: (applicationId: string) => void;
}

/**
 * The top of the applications list on a phone (pistes m1-mobile-bis, B): what
 * to do now. The closest interview, with how soon it is and the way back into
 * its training; or, with none coming, the application waiting longest for an
 * answer, as a nudge to follow up.
 */
export const NextStepCard = ({ step, onOpen }: NextStepCardProps) => {
  const { t } = useTranslation('app');
  const { dateFnsLocale } = useLocale();
  const titleId = useId();
  const { application, days } = step;
  const isInterview = step.kind === 'interview';

  const when =
    days === 0
      ? t('applications.nextStep.today')
      : days === 1
        ? t('applications.nextStep.tomorrow')
        : t('applications.nextStep.inDays', { count: days });

  return (
    <section
      aria-labelledby={titleId}
      className="bg-surface-raised rounded-card flex flex-col gap-3 p-4 motion-safe:animate-[rise-in_320ms_ease-out_both]"
    >
      <div className="flex items-center justify-between gap-3">
        <h3 id={titleId} className="text-button-m text-text-weak font-semibold">
          {isInterview
            ? t('applications.nextStep.interviewTitle')
            : t('applications.nextStep.followUpTitle')}
        </h3>
        {isInterview && (
          <span className="bg-warning-weak text-text text-body-s rounded-button shrink-0 px-2 py-0.5 font-semibold">
            {when}
          </span>
        )}
      </div>

      <div className="flex items-center gap-3">
        <span
          aria-hidden="true"
          className="bg-surface-card text-primary text-body-s-strong font-display flex h-8 w-8 shrink-0 items-center justify-center rounded-lg"
        >
          {(application.companyName ?? '?').charAt(0).toUpperCase()}
        </span>
        <span className="min-w-0 flex-1">
          <span className="text-body-m text-text font-display block truncate font-bold">
            {applicationName(application) ??
              t('applications.card.unknownCompany')}
          </span>
          <span className="text-body-s text-text-idle block truncate">
            {applicationSubtitle(
              application,
              t('applications.card.unknownRole'),
            )}
          </span>
        </span>
      </div>

      {isInterview && application.interviewAt ? (
        <p className="text-body-s text-text flex items-center gap-1.5">
          <CalendarIcon
            size={14}
            aria-hidden="true"
            className="text-accent shrink-0"
          />
          {capitalize(
            format(new Date(application.interviewAt), 'EEEE d MMMM', {
              locale: dateFnsLocale,
            }),
          )}
        </p>
      ) : (
        <p className="text-body-s text-text-weak flex items-start gap-1.5">
          <SentIcon
            size={14}
            aria-hidden="true"
            className="text-text-weaker mt-0.5 shrink-0"
          />
          {t('applications.nextStep.followUpHint', { count: days })}
        </p>
      )}

      <Button
        type="button"
        color="accent"
        className="w-full"
        onClick={() => onOpen(application.applicationId)}
      >
        {isInterview
          ? t('applications.card.resumeTraining')
          : t('applications.nextStep.open')}
      </Button>
    </section>
  );
};

export default NextStepCard;
