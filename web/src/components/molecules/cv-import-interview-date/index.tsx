import { DateField } from '@/components/molecules/date-field';
import { cn } from '@/utils/cn';
import { dateToDay, dayToDate } from '@/utils/date-input';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { iconMap } from '../../atoms/icon/icon-map';

const CloseIcon = iconMap.times;

interface InterviewDateFieldProps {
  value: Date | null;
  onChange: (date: Date | null) => void;
  /** See DateField: false while a refused date is typed. */
  onValidityChange?: (valid: boolean) => void;
}

/** Date → `YYYY-MM-DD` for the date field, in local time. */
const toDay = (date: Date | null): string =>
  date && !isNaN(date.getTime()) ? dateToDay(date) : '';

/** Whole days from today to `date` (negative once it has passed). */
const daysUntil = (date: Date | null): number | null => {
  if (!date || isNaN(date.getTime())) return null;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const target = new Date(date);
  target.setHours(0, 0, 0, 0);
  return Math.ceil((target.getTime() - today.getTime()) / 86_400_000);
};

/**
 * InterviewDateField Molecule
 * @description The optional interview date of the analysis, with a countdown
 * badge once a date is set and a button to clear it.
 */
export const InterviewDateField = ({
  value,
  onChange,
  onValidityChange,
}: InterviewDateFieldProps) => {
  const { t } = useTranslation('app');
  // While a refused date (31/02) is typed, the saved one is not what the
  // field shows: no countdown for it.
  const [refused, setRefused] = useState(false);
  const days = refused ? null : daysUntil(value);

  const urgency =
    days === null
      ? null
      : days < 0
        ? {
            label: t('cv.date.urgency.overdue'),
            tone: 'bg-error-weak text-error',
          }
        : {
            label:
              days === 0
                ? t('cv.date.urgency.today')
                : days === 1
                  ? t('cv.date.urgency.tomorrow')
                  : t('cv.date.urgency.daysLeft', { count: days }),
            tone:
              days <= 3
                ? 'bg-warning-weak text-warning'
                : 'bg-success-weak text-success',
          };

  return (
    <div>
      <div className="mb-2 flex items-center gap-2">
        <label
          htmlFor="cv-interview-date"
          className="text-label-m text-text-weak"
        >
          {t('cv.date.label')}
        </label>
        {urgency && (
          <span
            className={cn(
              'text-body-s-strong rounded-full px-2.5 py-0.5',
              urgency.tone,
            )}
          >
            {urgency.label}
          </span>
        )}
      </div>
      <div className="flex max-w-80 items-start gap-2">
        <DateField
          id="cv-interview-date"
          value={toDay(value)}
          aria-describedby="cv-interview-date-hint"
          onValidityChange={(valid) => {
            setRefused(!valid);
            onValidityChange?.(valid);
          }}
          onChange={(day) => {
            if (!day) return onChange(null);
            const date = dayToDate(day);
            date.setHours(0, 0, 0, 0);
            onChange(date);
          }}
          className="flex-1"
        />
        {value && (
          <button
            type="button"
            onClick={() => onChange(null)}
            aria-label={t('cv.date.clear')}
            title={t('cv.date.clear')}
            className="text-text-weak border-border hover:bg-surface-hover focus-ring rounded-button flex h-12 w-12 cursor-pointer items-center justify-center border"
          >
            <CloseIcon size={16} aria-hidden="true" />
          </button>
        )}
      </div>
      <p
        id="cv-interview-date-hint"
        className={cn(
          'text-body-s mt-2',
          days !== null && days < 0 ? 'text-error' : 'text-text-weaker',
        )}
      >
        {days !== null && days < 0 ? t('cv.date.pastDate') : t('cv.date.hint')}
      </p>
    </div>
  );
};
