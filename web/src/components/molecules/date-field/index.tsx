import { DateCalendar } from '@/components/atoms/date-calendar';
import { FieldError } from '@/components/atoms/field-error';
import { iconMap } from '@/components/atoms/icon/icon-map';
import { useLocale } from '@/hooks/i18n/useLocale';
import { useDateInputDraft } from '@/hooks/utils/useDateInputDraft';
import { cn } from '@/utils/cn';
import {
  MAX_YEAR,
  MIN_YEAR,
  dayOrderFor,
  dayPattern,
  dayToDate,
  formatDay,
} from '@/utils/date-input';
import { format } from 'date-fns';
import { type RefObject, useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { DatePanel } from './date-panel';

const CalendarIcon = iconMap.agenda;

const SIZES = {
  sm: { input: 'h-8 pl-2 pr-8 text-body-s', button: 'right-1 h-6 w-6' },
  md: { input: 'h-10 pl-3 pr-10 text-body-m', button: 'right-1 h-8 w-8' },
  lg: { input: 'h-12 pl-4 pr-11 text-body-m', button: 'right-2 h-8 w-8' },
};

interface DateFieldProps {
  /** For a visible `<label htmlFor>`. */
  id?: string;
  /** `YYYY-MM-DD`, or `''` for no date. */
  value: string;
  /** Called with a complete, valid day, or `''` when the field is left
   * empty. Never with a date still being typed. */
  onChange: (day: string) => void;
  /** Name when there is no visible label. */
  'aria-label'?: string;
  /** Ids of the caller's hint, read after the field's own format. */
  'aria-describedby'?: string;
  size?: keyof typeof SIZES;
  /** The calendar button; off inside a panel that already shows one. */
  calendar?: boolean;
  /** Told whenever the typed date becomes refused (`false`: complete but
   * impossible or out of bounds) or fine again. A refused date is kept on
   * screen and never reported through `onChange`, so a form must block its
   * submit while this is false. */
  onValidityChange?: (valid: boolean) => void;
  /** The value belongs to a form not sent yet, not to a saved date: a half-typed
   * or refused date stays on screen and is reported as `''`, instead of going back to the
   * last whole one, which the form would then save. */
  isFormDraft?: boolean;
  /** Focus the field on mount. */
  focusOnMount?: boolean;
  /** Enter in the field (the form is not submitted when this is set), with the
   * day it held: `''` when it was empty or half typed. */
  onEnter?: (day: string) => void;
  className?: string;
}

/**
 * DateField Molecule
 * @description A date typed in the order of the app's language (FR
 * `JJ/MM/AAAA`, EN `MM/DD/YYYY`) with a button that opens a calendar, on the
 * WAI-ARIA "date picker dialog" pattern. Slashes are placed while typing;
 * only a whole day with a four-digit year between 1900 and 2100 is reported,
 * so a year typed one digit at a time is never saved. A half-typed date goes
 * back to the saved one on leaving; a complete but impossible one stays, with
 * an error under the field. Alt+ArrowDown opens the calendar too.
 */
export const DateField = ({
  id,
  value,
  onChange,
  'aria-label': ariaLabel,
  'aria-describedby': describedBy,
  size = 'lg',
  calendar = true,
  isFormDraft,
  focusOnMount,
  onValidityChange,
  onEnter,
  className,
}: DateFieldProps) => {
  const { t } = useTranslation('common');
  const { language, dateFnsLocale } = useLocale();
  const order = dayOrderFor(language);
  const { text, error, change, leave } = useDateInputDraft(
    value,
    order,
    onChange,
    isFormDraft,
  );
  const [open, setOpen] = useState(false);
  const anchorRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const hintId = useId();
  const errorId = useId();
  const placeholder = dayPattern(order, {
    day: t('dateField.parts.day'),
    month: t('dateField.parts.month'),
    year: t('dateField.parts.year'),
  });

  const validityRef = useRef(onValidityChange);
  validityRef.current = onValidityChange;
  const valid = error === null;
  useEffect(() => {
    validityRef.current?.(valid);
  }, [valid]);

  // The panel of a compact trigger was opened to type a date.
  useEffect(() => {
    if (focusOnMount) inputRef.current?.focus();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- on mount only
  }, []);

  const close = (returnFocus: boolean) => {
    setOpen(false);
    if (returnFocus) inputRef.current?.focus();
  };

  return (
    <div className={className}>
      <div ref={anchorRef} className="relative">
        <input
          ref={inputRef}
          id={id}
          type="text"
          inputMode="numeric"
          autoComplete="off"
          maxLength={10}
          placeholder={placeholder}
          value={text}
          aria-label={ariaLabel}
          aria-invalid={error ? true : undefined}
          aria-describedby={[hintId, error && errorId, describedBy]
            .filter(Boolean)
            .join(' ')}
          onChange={(event) => change(event.target.value)}
          // A pasted date replaces the field, read whole: `maxLength` would
          // otherwise cut `01 / 08 / 2027` before it is cleaned.
          onPaste={(event) => {
            event.preventDefault();
            change(event.clipboardData.getData('text'));
          }}
          onBlur={leave}
          onKeyDown={(event) => {
            if (calendar && event.altKey && event.key === 'ArrowDown') {
              event.preventDefault();
              setOpen(true);
            } else if (onEnter && event.key === 'Enter') {
              event.preventDefault();
              // A refused date keeps the field, its error and the focus: the
              // compact panel must not close on it without a word.
              if (error) return;
              onEnter(leave());
            }
          }}
          className={cn(
            'text-text bg-surface border-border-input placeholder:text-text-weakest focus-visible:border-accent focus-visible:ring-accent rounded-button w-full border tabular-nums outline-none focus-visible:ring-2',
            error && 'border-error',
            SIZES[size].input,
          )}
        />
        <span id={hintId} className="sr-only">
          {t('dateField.format', { format: placeholder })}
        </span>
        {calendar && (
          <button
            type="button"
            aria-label={
              value
                ? t('dateField.openCalendarWithDate', {
                    date: format(dayToDate(value), 'PPPP', {
                      locale: dateFnsLocale,
                    }),
                  })
                : t('dateField.openCalendar')
            }
            aria-haspopup="dialog"
            aria-expanded={open}
            onClick={() => setOpen((was) => !was)}
            className={cn(
              'text-icon hover:text-icon-hover hover:bg-surface-raised rounded-button absolute top-1/2 flex -translate-y-1/2 cursor-pointer items-center justify-center focus-ring',
              open && 'bg-accent-weak text-accent-hover',
              SIZES[size].button,
            )}
          >
            <CalendarIcon size={16} aria-hidden="true" />
          </button>
        )}
        {open && (
          <DatePanel
            anchorRef={anchorRef}
            onClose={close}
            label={t('dateField.calendar')}
          >
            <DateCalendar
              value={value}
              focusOnMount
              onSelect={(day) => {
                // As if typed: the pick replaces a refused text, even when it
                // is the day already held.
                change(formatDay(day, order));
                close(true);
              }}
            />
          </DatePanel>
        )}
      </div>
      {error && (
        <FieldError
          id={errorId}
          message={
            error === 'year'
              ? t('dateField.errors.year', { min: MIN_YEAR, max: MAX_YEAR })
              : t('dateField.errors.invalid')
          }
        />
      )}
    </div>
  );
};

/**
 * The same panel opened from a compact trigger (the roadmap's interview
 * pill, the table's "add a date" button, the board card's date): no room for
 * a field there, so the panel holds the typed field, focused, above the
 * calendar.
 */
export const DatePickerPanel = ({
  anchorRef,
  label,
  value,
  onChange,
  onClose,
}: {
  anchorRef: RefObject<HTMLElement | null>;
  label: string;
  value: string;
  onChange: (day: string) => void;
  onClose: (returnFocus: boolean) => void;
}) => (
  <DatePanel anchorRef={anchorRef} onClose={onClose} label={label}>
    <DateField
      value={value}
      onChange={onChange}
      aria-label={label}
      size="md"
      calendar={false}
      focusOnMount
      onEnter={() => onClose(true)}
      className="mb-3"
    />
    <DateCalendar
      value={value}
      onSelect={(day) => {
        if (day !== value) onChange(day);
        onClose(true);
      }}
    />
  </DatePanel>
);

export default DateField;
