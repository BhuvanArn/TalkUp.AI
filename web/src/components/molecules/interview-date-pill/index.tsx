import { iconMap } from '@/components/atoms/icon/icon-map';
import { DatePickerPanel } from '@/components/molecules/date-field';
import { useLocale } from '@/hooks/i18n/useLocale';
import { useUpdateApplicationInterviewAt } from '@/services/applications/hooks';
import { dateInputToIso, daysUntil, isoToDateInput } from '@/utils/date-input';
import { format, isThisYear } from 'date-fns';
import { useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

const CalendarIcon = iconMap.schedule;

interface InterviewDatePillProps {
  applicationId: string;
  /** ISO string, null until scheduled (application.interviewAt). */
  interviewAt: string | null;
}

/**
 * The interview's date, at the top of the path. One clickable control in both
 * states:
 * - unset: dashed "Add the interview date".
 * - set: the day and how far it is, in calendar days, as one sentence.
 *
 * Either way the whole control is a button that opens the date panel (a typed
 * field above a calendar, see DateField) on the current date, to SET a date
 * when unset or to EDIT it. Writes `interview_at` via the existing mutation,
 * once per complete day: never per digit typed.
 */
export const InterviewDatePill = ({
  applicationId,
  interviewAt,
}: InterviewDatePillProps) => {
  const { t } = useTranslation('app');
  const { dateFnsLocale } = useLocale();
  const buttonRef = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const nameId = useId();
  const contentId = useId();
  const updateInterviewAt = useUpdateApplicationInterviewAt();

  // An unreadable date counts as none: format() would throw on it.
  const days = daysUntil(interviewAt);
  const isSet = interviewAt !== null && days !== null;

  const sentence = () => {
    if (!isSet) return t('applications.interviewPill.add');
    const date = new Date(interviewAt);
    const day = (pattern: string) =>
      format(date, pattern, { locale: dateFnsLocale });
    if (days < 0) {
      return t('applications.interviewPill.past', {
        date: day(isThisYear(date) ? 'd MMMM' : 'd MMMM yyyy'),
      });
    }
    if (days === 0) return t('applications.interviewPill.today');
    return t('applications.interviewPill.ahead', {
      count: days,
      // Far away, the year shows a mistyped one.
      date: day(days < 365 ? 'EEEE d MMMM' : 'EEEE d MMMM yyyy'),
    });
  };

  const tone = isSet
    ? 'bg-accent-weak text-accent-hover border-transparent hover:border-accent'
    : 'border-border-input border-dashed text-text-weak hover:border-accent hover:text-accent-hover';

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        // Set: named « Interview date » then what it shows, as the native
        // input was; unset, « Add the interview date » already says it.
        aria-labelledby={isSet ? `${nameId} ${contentId}` : undefined}
        onClick={() => setOpen((was) => !was)}
        className={`focus-ring rounded-button text-body-m relative flex min-h-10 cursor-pointer items-start gap-2 border px-3 py-2 text-left transition-colors ${tone}`}
      >
        <CalendarIcon
          size={16}
          aria-hidden="true"
          className="mt-0.5 shrink-0"
        />
        {isSet && (
          <span id={nameId} className="sr-only">
            {t('applications.card.interviewDate')}
          </span>
        )}
        <span id={contentId} className="min-w-0">
          {sentence()}
          {isSet && (
            <>
              {' '}
              <span className="whitespace-nowrap underline underline-offset-[3px]">
                {t('applications.interviewPill.edit')}
              </span>
            </>
          )}
        </span>
      </button>
      {open && (
        <DatePickerPanel
          anchorRef={buttonRef}
          label={t('applications.card.interviewDate')}
          value={isSet ? isoToDateInput(interviewAt) : ''}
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
