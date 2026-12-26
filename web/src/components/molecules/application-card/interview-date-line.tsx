import { iconMap } from '@/components/atoms/icon/icon-map';
import { DatePickerPanel } from '@/components/molecules/date-field';
import { useLocale } from '@/hooks/i18n/useLocale';
import { cn } from '@/utils/cn';
import { dateInputToIso, isoToDateInput } from '@/utils/date-input';
import { format } from 'date-fns/format';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

const CalendarIcon = iconMap.schedule;
const CalendarPlus = iconMap['calendar-plus'];

interface InterviewDateLineProps {
  /** ISO string, null until scheduled. */
  interviewAt: string | null;
  /** The application is at the interview step: without a date, the line asks
   * for one instead of saying that no interview is planned. */
  isExpected: boolean;
  disabled: boolean;
  onChange: (interviewAt: string) => void;
}

/**
 * The interview line of an application card. A date is a button that changes
 * it; at the interview step, a missing one is a button that adds it. Both open
 * the date panel (a typed field above a calendar). Before that step, it is the
 * plain fact that nothing is planned.
 */
export const InterviewDateLine = ({
  interviewAt,
  isExpected,
  disabled,
  onChange,
}: InterviewDateLineProps) => {
  const { t } = useTranslation('app');
  const { dateFnsLocale } = useLocale();
  const buttonRef = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);

  if (!interviewAt && !isExpected) {
    return (
      <div className="text-text-weakest mt-2 flex min-h-6 items-center gap-1.5">
        <CalendarIcon size={14} aria-hidden="true" className="shrink-0" />
        <span className="text-body-s">
          {t('applications.card.noInterview')}
        </span>
      </div>
    );
  }

  const Icon = interviewAt ? CalendarIcon : CalendarPlus;

  return (
    <div className="mt-2">
      <button
        ref={buttonRef}
        type="button"
        // Not `disabled`: saving the date is what makes the card pending, and
        // the focus that comes back here would be lost.
        aria-disabled={disabled}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => {
          if (!disabled) setOpen((was) => !was);
        }}
        className={cn(
          'rounded-button inline-flex min-h-6 cursor-pointer items-center gap-1.5 text-left focus-ring aria-disabled:cursor-not-allowed',
          interviewAt
            ? 'text-body-s text-text-weak hover:text-text'
            : 'text-body-s-strong text-accent hover:text-accent-hover',
        )}
      >
        <Icon size={14} aria-hidden="true" className="text-accent shrink-0" />
        {interviewAt ? (
          <span className="decoration-border-strong underline underline-offset-4">
            {t('applications.card.interviewOn', {
              date: format(new Date(interviewAt), 'd MMM yyyy', {
                locale: dateFnsLocale,
              }),
            })}
          </span>
        ) : (
          t('applications.interviewPill.add')
        )}
      </button>
      {open && (
        <DatePickerPanel
          anchorRef={buttonRef}
          label={t('applications.card.interviewDate')}
          value={isoToDateInput(interviewAt)}
          onChange={(day) => {
            if (day) onChange(dateInputToIso(day));
          }}
          onClose={(returnFocus) => {
            setOpen(false);
            if (returnFocus) buttonRef.current?.focus();
          }}
        />
      )}
    </div>
  );
};
