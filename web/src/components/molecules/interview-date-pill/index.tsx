import { iconMap } from '@/components/atoms/icon/icon-map';
import { DatePickerPanel } from '@/components/molecules/date-field';
import { useLocale } from '@/hooks/i18n/useLocale';
import { useUpdateApplicationInterviewAt } from '@/services/applications/hooks';
import { dateInputToIso, isoToDateInput } from '@/utils/date-input';
import { format } from 'date-fns';
import { useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

const PlusIcon = iconMap.plus;

interface InterviewDatePillProps {
  applicationId: string;
  /** ISO string, null until scheduled (application.interviewAt). */
  interviewAt: string | null;
  /** Steps of the path left to prepare, to suggest a pace; 0 hides it. */
  topicsCount: number;
}

const MS_PER_DAY = 86_400_000;

/**
 * Interview-date pill. One clickable control in both states:
 * - unset: dashed "Add interview date" with a leading + icon.
 * - set: date + countdown + suggested pace (all computed client-side).
 *
 * Either way the whole pill is a button that opens the date panel (a typed
 * field above a calendar, see DateField) on the current date, to SET a date
 * when unset or to EDIT it. Writes `interview_at` via the existing mutation,
 * once per complete day: never per digit typed.
 */
export const InterviewDatePill = ({
  applicationId,
  interviewAt,
  topicsCount,
}: InterviewDatePillProps) => {
  const { t } = useTranslation('app');
  const { dateFnsLocale } = useLocale();
  const buttonRef = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const nameId = useId();
  const contentId = useId();
  const updateInterviewAt = useUpdateApplicationInterviewAt();

  const pillClass = interviewAt
    ? 'bg-accent-weak text-accent-hover border-transparent hover:border-accent'
    : 'border-border border-dashed text-text-weak hover:border-accent hover:text-accent hover:bg-accent-weak';

  let content;
  if (interviewAt) {
    const daysLeft = Math.max(
      0,
      Math.ceil((new Date(interviewAt).getTime() - Date.now()) / MS_PER_DAY),
    );
    const weeks = Math.max(1, daysLeft / 7);
    const pace =
      topicsCount > 0 ? Math.max(1, Math.ceil(topicsCount / weeks)) : 0;
    content = (
      <>
        <span className="text-label-m">
          {t('applications.interviewPill.date', {
            date: format(new Date(interviewAt), 'd MMM yyyy', {
              locale: dateFnsLocale,
            }),
          })}
        </span>
        <span className="text-body-s">
          • {t('applications.interviewPill.daysLeft', { count: daysLeft })}
        </span>
        {pace > 0 && (
          <span className="text-body-s">
            • {t('applications.interviewPill.pace', { count: pace })}
          </span>
        )}
        <span className="text-body-s underline">
          • {t('applications.interviewPill.edit')}
        </span>
      </>
    );
  } else {
    content = (
      <span className="text-label-m flex items-center gap-1.5">
        <PlusIcon size={14} aria-hidden="true" />
        {t('applications.interviewPill.add')}
      </span>
    );
  }

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        // Set: named « Interview date » then what it shows, as the native
        // input was; unset, « Add interview date » already says it.
        aria-labelledby={interviewAt ? `${nameId} ${contentId}` : undefined}
        onClick={() => setOpen((was) => !was)}
        className={`relative flex cursor-pointer flex-wrap items-center gap-2 rounded-full border px-4 py-2 text-left transition-colors focus-ring ${pillClass}`}
      >
        {interviewAt && (
          <span id={nameId} className="sr-only">
            {t('applications.card.interviewDate')}
          </span>
        )}
        <span id={contentId} className="contents">
          {content}
        </span>
      </button>
      {open && (
        <DatePickerPanel
          anchorRef={buttonRef}
          label={t('applications.card.interviewDate')}
          value={isoToDateInput(interviewAt)}
          onChange={(day) => {
            if (!day) return;
            updateInterviewAt.mutate({
              applicationId,
              interviewAt: dateInputToIso(day),
            });
          }}
          onClose={(returnFocus) => {
            setOpen(false);
            if (returnFocus) buttonRef.current?.focus();
          }}
        />
      )}
    </>
  );
};

export default InterviewDatePill;
