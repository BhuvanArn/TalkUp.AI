import {
  type DayOrder,
  formatDay,
  parseDay,
  toTyped,
} from '@/utils/date-input';
import { useState } from 'react';

/**
 * The text of a typed date field. It keeps what is typed and reports only a
 * day that exists, with a four-digit year inside the bounds: typing the year
 * one digit at a time (2, 20, 202) never saves 1902, and nothing is sent per
 * digit. A complete but impossible date (31/02, year 1027) gives an `error`
 * and saves nothing.
 *
 * @param value - The saved day, `YYYY-MM-DD` (`''` for none). When it
 *   changes (saved, cleared elsewhere, rolled back), the text follows it.
 * @param order - The parts' order for the active language.
 * @param onChange - Called with a new complete day, or `''` when the field is
 *   left empty.
 * @param isFormDraft - The value is a form's own, not saved yet: nothing to go
 *   back to. A half-typed date stays on screen and counts as no date (`''`).
 * @returns `text` and `change` for the input, `error` once the typed date is
 *   complete but refused, and `leave` for its blur: a date left half typed
 *   goes back to the saved one, so it never erases it. It returns the day that
 *   was typed in full, `''` for an empty or half-typed field.
 */
export const useDateInputDraft = (
  value: string,
  order: DayOrder,
  onChange: (day: string) => void,
  isFormDraft = false,
) => {
  const [text, setText] = useState(() => formatDay(value, order));
  const [error, setError] = useState<'year' | 'invalid' | null>(null);
  const [last, setLast] = useState(`${value}|${order}`);
  if (`${value}|${order}` !== last) {
    setLast(`${value}|${order}`);
    setText(formatDay(value, order));
    setError(null);
  }

  const change = (raw: string) => {
    const masked = toTyped(raw, order);
    setText(masked);
    const parsed = parseDay(masked, order);
    setError(parsed && 'error' in parsed ? parsed.error : null);
    if (parsed && 'day' in parsed && parsed.day !== value) {
      onChange(parsed.day);
    }
    if (isFormDraft && parsed === null && value !== '') {
      // Its own change: the text being typed must not follow it.
      setLast(`|${order}`);
      onChange('');
    }
  };

  const leave = (): string => {
    // Emptied on purpose: cleared, but only on leaving, so selecting the
    // text to type over it does not erase the saved date on the way.
    if (text === '') {
      if (value !== '') onChange('');
      return '';
    }
    const parsed = parseDay(text, order);
    if (parsed === null) {
      if (!isFormDraft) setText(formatDay(value, order));
    } else if ('day' in parsed) {
      setText(formatDay(parsed.day, order));
      return parsed.day;
    }
    return '';
  };

  return { text, error, change, leave };
};
