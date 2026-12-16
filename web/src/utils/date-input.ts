/**
 * Helpers for native `<input type="date">` values (`YYYY-MM-DD`). Kept apart
 * from `utils/time`, which loads i18n: a component that only needs these must
 * not pull the translations in (it slowed the agenda modal's tests past their
 * timeout).
 */
import { format } from 'date-fns';

/**
 * `<input type="date">` yields a bare `YYYY-MM-DD`. `new Date(str)` would
 * parse it as UTC midnight, which renders one day earlier west of UTC. Build a
 * LOCAL date instead so the stored ISO round-trips to the calendar day picked.
 */
export const dateInputToIso = (value: string): string => {
  const [year, month, day] = value.split('-').map(Number);
  return new Date(year, month - 1, day).toISOString();
};

/** Whether a date input holds a full day. Typing the year from the keyboard
 * fires a change per digit (0002, 0020, 0202, 2026): only the last is a real
 * date, so anything before 1900 is a year still being typed. */
export const isCompleteDateInput = (value: string): boolean =>
  /^\d{4}-\d{2}-\d{2}$/.test(value) && Number(value.slice(0, 4)) >= 1900;

/** Stored ISO -> the `YYYY-MM-DD` a date input expects, in LOCAL time so it
 * shows the stored calendar day (see above). Empty for no date. */
export const isoToDateInput = (iso: string | null): string =>
  iso ? format(new Date(iso), 'yyyy-MM-dd') : '';

/** `max` for date inputs: keeps the year to four digits, so a fifth digit
 * typed by mistake doesn't push it to year 20271. */
export const MAX_DATE_INPUT = '9999-12-31';

/** Whether an empty date input is only half typed (a day without its month,
 * say), not cleared: the browser reports `''` for both, and flags the first
 * as bad input. Such a value must not erase a saved date. */
export const isDateInputHalfTyped = (input: HTMLInputElement): boolean =>
  input.value === '' && input.validity.badInput;
