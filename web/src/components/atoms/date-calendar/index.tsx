import { iconMap } from '@/components/atoms/icon/icon-map';
import { useLocale } from '@/hooks/i18n/useLocale';
import { cn } from '@/utils/cn';
import { MAX_YEAR, MIN_YEAR, dateToDay, dayToDate } from '@/utils/date-input';
import {
  addDays,
  addMonths,
  addYears,
  endOfWeek,
  format,
  isSameDay,
  isSameMonth,
  startOfMonth,
  startOfWeek,
} from 'date-fns';
import { type KeyboardEvent, useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

const PrevIcon = iconMap['caret-left'];
const NextIcon = iconMap['caret-right'];

/** Six weeks always, so the panel does not change height between months. */
const CELLS = 42;

const MIN_DATE = new Date(MIN_YEAR, 0, 1, 12);
const MAX_DATE = new Date(MAX_YEAR, 11, 31, 12);
const clamp = (date: Date) =>
  date < MIN_DATE ? MIN_DATE : date > MAX_DATE ? MAX_DATE : date;

interface DateCalendarProps {
  /** Selected day, `YYYY-MM-DD`, or `''`: the month opens on today. */
  value: string;
  onSelect: (day: string) => void;
  /** Focus the selected (or today's) day on mount: the panel was opened to
   * pick in the grid. Off when a typed field above takes the focus. */
  focusOnMount?: boolean;
}

const NAV_BUTTON =
  'text-icon hover:text-icon-hover hover:bg-surface-raised disabled:text-text-disabled flex h-8 w-8 cursor-pointer items-center justify-center rounded-button focus-ring disabled:cursor-not-allowed disabled:hover:bg-transparent';

/**
 * DateCalendar Atom
 * @description One month of days, on the WAI-ARIA date picker grid: one tab
 * stop (roving tabindex) on the focused day; arrows move by a day or a week,
 * Home / End to the start or end of the week, Page Up / Down by a month
 * (with Shift, a year). Weeks start on the language's first day. Days of the
 * neighbouring months are printed for context but inert, so a day is never
 * twice in the grid.
 */
export const DateCalendar = ({
  value,
  onSelect,
  focusOnMount = false,
}: DateCalendarProps) => {
  const { t } = useTranslation('common');
  const { dateFnsLocale } = useLocale();
  const titleId = useId();
  const gridRef = useRef<HTMLDivElement>(null);
  const [focused, setFocused] = useState(() =>
    clamp(value ? dayToDate(value) : new Date()),
  );
  // Move the DOM focus only when the keyboard moved the day (or on mount),
  // never on a plain re-render.
  const moveFocus = useRef(focusOnMount);

  // The value typed in the field above: the grid follows it.
  const [lastValue, setLastValue] = useState(value);
  if (value !== lastValue) {
    setLastValue(value);
    if (value) setFocused(clamp(dayToDate(value)));
  }

  const focusedDay = dateToDay(focused);
  useEffect(() => {
    if (!moveFocus.current) return;
    moveFocus.current = false;
    gridRef.current
      ?.querySelector<HTMLButtonElement>(`[data-day="${focusedDay}"]`)
      ?.focus();
  }, [focusedDay]);

  const weekStartsOn = dateFnsLocale.options?.weekStartsOn ?? 0;
  const first = startOfWeek(startOfMonth(focused), { weekStartsOn });
  const days = Array.from({ length: CELLS }, (_, i) => addDays(first, i));
  const weekdays = days.slice(0, 7);
  const today = new Date();

  const go = (date: Date, focus = true) => {
    const next = clamp(date);
    // Armed only when the day changes: a key clamped at a bound keeps the
    // same day, the effect does not run, and the flag would then pull the
    // focus into the grid on some later, unrelated change.
    if (dateToDay(next) === focusedDay) return;
    moveFocus.current = focus;
    setFocused(next);
  };
  const atMin = isSameMonth(focused, MIN_DATE);
  const atMax = isSameMonth(focused, MAX_DATE);

  const onKeyDown = (event: KeyboardEvent) => {
    const moves: Record<string, () => Date> = {
      ArrowLeft: () => addDays(focused, -1),
      ArrowRight: () => addDays(focused, 1),
      ArrowUp: () => addDays(focused, -7),
      ArrowDown: () => addDays(focused, 7),
      Home: () => startOfWeek(focused, { weekStartsOn }),
      End: () => endOfWeek(focused, { weekStartsOn }),
      PageUp: () =>
        event.shiftKey ? addYears(focused, -1) : addMonths(focused, -1),
      PageDown: () =>
        event.shiftKey ? addYears(focused, 1) : addMonths(focused, 1),
    };
    const move = moves[event.key];
    if (!move) return;
    event.preventDefault();
    go(move());
  };

  return (
    <div>
      <div className="mb-2 flex items-center justify-between gap-2">
        <button
          type="button"
          aria-label={t('dateField.previousMonth')}
          disabled={atMin}
          onClick={() => go(addMonths(focused, -1), false)}
          className={NAV_BUTTON}
        >
          <PrevIcon size={16} aria-hidden="true" />
        </button>
        <p
          id={titleId}
          aria-live="polite"
          className="text-label-m text-text font-semibold first-letter:uppercase"
        >
          {format(focused, 'LLLL yyyy', { locale: dateFnsLocale })}
        </p>
        <button
          type="button"
          aria-label={t('dateField.nextMonth')}
          disabled={atMax}
          onClick={() => go(addMonths(focused, 1), false)}
          className={NAV_BUTTON}
        >
          <NextIcon size={16} aria-hidden="true" />
        </button>
      </div>
      <div role="grid" aria-labelledby={titleId} ref={gridRef}>
        <div role="row" className="grid grid-cols-7">
          {weekdays.map((day) => (
            <span
              key={day.toISOString()}
              role="columnheader"
              aria-label={format(day, 'EEEE', { locale: dateFnsLocale })}
              className="text-body-s text-text-weaker pb-1 text-center"
            >
              <span aria-hidden="true">
                {format(day, 'EEEEEE', { locale: dateFnsLocale })}
              </span>
            </span>
          ))}
        </div>
        {Array.from({ length: CELLS / 7 }, (_, week) => (
          <div key={week} role="row" className="grid grid-cols-7 gap-0.5">
            {days.slice(week * 7, week * 7 + 7).map((day) => {
              const iso = dateToDay(day);
              if (!isSameMonth(day, focused)) {
                return (
                  <span
                    key={iso}
                    role="gridcell"
                    className="text-body-m text-text-weakest flex h-9 items-center justify-center tabular-nums"
                  >
                    <span aria-hidden="true">{day.getDate()}</span>
                  </span>
                );
              }
              const selected = iso === value;
              const isToday = isSameDay(day, today);
              return (
                <span key={iso} role="gridcell" aria-selected={selected}>
                  <button
                    type="button"
                    data-day={iso}
                    tabIndex={iso === focusedDay ? 0 : -1}
                    aria-label={format(day, 'PPPP', { locale: dateFnsLocale })}
                    aria-current={isToday ? 'date' : undefined}
                    onClick={() => onSelect(iso)}
                    onFocus={() => setFocused(day)}
                    onKeyDown={onKeyDown}
                    className={cn(
                      'text-body-m flex h-9 w-full cursor-pointer items-center justify-center rounded-button tabular-nums focus-ring focus-visible:ring-offset-1',
                      selected
                        ? 'bg-accent text-on-accent font-semibold'
                        : 'text-text hover:bg-surface-raised',
                      isToday &&
                        !selected &&
                        'ring-accent font-semibold ring-1 ring-inset',
                    )}
                  >
                    {day.getDate()}
                  </button>
                </span>
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
};

export default DateCalendar;
