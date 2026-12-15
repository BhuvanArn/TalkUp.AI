import { cn } from '@/utils/cn';
import { MAX_DATE_INPUT } from '@/utils/date-input';
import { isCompleteDateInput } from '@/utils/time';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { iconMap } from '../../atoms/icon/icon-map';

const CloseIcon = iconMap.times;

interface InterviewDateFieldProps {
  value: Date | null;
  onChange: (date: Date | null) => void;
}

/** Date → `YYYY-MM-DD` for a native date input, in local time. */
const toInputValue = (date: Date | null): string => {
  if (!date || isNaN(date.getTime())) return '';
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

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
}: InterviewDateFieldProps) => {
  const { t } = useTranslation('app');
  const days = daysUntil(value);

  // The field keeps what is typed and only reports a complete day. Feeding a
  // half-typed year back (0002 is read as 1902) is how "01082027" became 1907.
  const external = toInputValue(value);
  const [draft, setDraft] = useState(external);
  const [lastExternal, setLastExternal] = useState(external);
  if (external !== lastExternal) {
    setLastExternal(external);
    setDraft(external);
  }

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
      <div className="flex max-w-80 items-center gap-2">
        <input
          id="cv-interview-date"
          type="date"
          value={draft}
          max={MAX_DATE_INPUT}
          aria-describedby="cv-interview-date-hint"
          onChange={(e) => {
            const next = e.target.value;
            setDraft(next);
            if (!next) return onChange(null);
            if (!isCompleteDateInput(next)) return;
            const [year, month, day] = next.split('-').map(Number);
            onChange(new Date(year, month - 1, day));
          }}
          className="text-body-m text-text bg-surface border-border-input focus-visible:border-accent focus-visible:ring-accent rounded-button h-12 flex-1 cursor-pointer border px-4 outline-none focus-visible:ring-2"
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
