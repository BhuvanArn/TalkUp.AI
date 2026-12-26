/**
 * Helpers for a calendar day typed or picked in `DateField`, kept as the
 * `YYYY-MM-DD` string the old native inputs produced, so callers and the
 * agenda's form read it unchanged. Kept apart from `utils/time`, which loads
 * i18n: a component that only needs these must not pull the translations in
 * (it slowed the agenda modal's tests past their timeout).
 */
import { differenceInCalendarDays, format, startOfDay } from 'date-fns';

/** Years a date field accepts. A year typed digit by digit (2, 20, 202)
 * is never a date: only four digits inside these bounds count. */
export const MIN_YEAR = 1900;
export const MAX_YEAR = 2100;

/** Order of the parts as the user types them: French `JJ/MM/AAAA`, English
 * (US) `MM/DD/YYYY`. */
export type DayOrder = 'dmy' | 'mdy';

export const dayOrderFor = (language: string): DayOrder =>
  language === 'en' ? 'mdy' : 'dmy';

/** The format shown to the user, built from the same order as the parser,
 * so the hint can never disagree with what is read: `JJ/MM/AAAA` from the
 * French letters, `MM/DD/YYYY` from the English ones. */
export const dayPattern = (
  order: DayOrder,
  parts: { day: string; month: string; year: string },
): string =>
  (order === 'dmy'
    ? [parts.day, parts.month, parts.year]
    : [parts.month, parts.day, parts.year]
  ).join('/');

/** `YYYY-MM-DD` -> a LOCAL noon ISO, as the server stores a day Tali sets
 * (noon in the user's zone): far from midnight, so a zone within 12 hours of
 * the one it was picked in shows the same day. `new Date('2026-08-01')`
 * would be UTC midnight, which renders one day earlier west of UTC. */
export const dateInputToIso = (value: string): string => {
  const [year, month, day] = value.split('-').map(Number);
  return new Date(year, month - 1, day, 12).toISOString();
};

/** Stored ISO -> `YYYY-MM-DD`, in LOCAL time so it shows the stored calendar
 * day (see above). Empty for no date. */
export const isoToDateInput = (iso: string | null): string =>
  iso ? format(new Date(iso), 'yyyy-MM-dd') : '';

/** An application's interview date is a day, stored at some hour of it
 * (noon from the date field, Tali and the CV analysis; midnight for days set
 * before): it is still
 * ahead until that day is over, never past from its first minute. */
export const isDayAhead = (day: string | Date, now: Date): boolean =>
  new Date(day) >= startOfDay(now);

/** Calendar days from today to a stored day: 0 today, 1 tomorrow whatever the
 * hour, negative once it is past. Null for no date or an unreadable one. */
export const daysUntil = (
  day: string | Date | null,
  now: Date = new Date(),
): number | null => {
  const days = day ? differenceInCalendarDays(new Date(day), now) : NaN;
  return Number.isNaN(days) ? null : days;
};

/** A `YYYY-MM-DD` day -> a local Date at noon (no DST edge can shift it). */
export const dayToDate = (day: string): Date => {
  const [year, month, date] = day.split('-').map(Number);
  return new Date(year, month - 1, date, 12);
};

export const dateToDay = (date: Date): string => format(date, 'yyyy-MM-dd');

const pad = (n: number) => String(n).padStart(2, '0');

/** `YYYY-MM-DD` -> what the field shows in that order; `''` for no day. */
export const formatDay = (day: string, order: DayOrder): string => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
  if (!m) return '';
  const [, y, mo, d] = m;
  return order === 'dmy' ? `${d}/${mo}/${y}` : `${mo}/${d}/${y}`;
};

/**
 * What was typed or pasted, as the field shows it. A date written year first
 * (`2027-08-01`, `2027/08/01`, the ISO form copied from elsewhere) is read
 * as such and put in the language order before the mask, which would
 * otherwise cut its year in two.
 */
export const toTyped = (text: string, order: DayOrder): string => {
  const iso = /^\s*(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})\s*$/.exec(text);
  if (!iso) return maskDay(text);
  const [, y, m, d] = iso;
  return formatDay(`${y}-${pad(Number(m))}-${pad(Number(d))}`, order);
};

/** Widths of the two first parts and the year. */
const WIDTHS = [2, 2, 4];

/**
 * Keeps what a `__/__/____` field can hold and places the slashes. Works on
 * the parts the user typed, so `1/8` stays the 1st of August instead of
 * collapsing to `18`; digits past a part's width spill into the next one, so
 * `01082027` typed without a slash lands as `01/08/2027`. A trailing slash is
 * kept (the user moved on) and pads the part it closes.
 */
export const maskDay = (text: string): string => {
  const typed = text.replace(/[^\d/]/g, '').split('/');
  const parts: string[] = [];
  let carry = '';
  for (const width of WIDTHS) {
    const part = carry + (typed[parts.length] ?? '');
    carry = part.slice(width);
    parts.push(part.slice(0, width));
  }
  const last = parts.reduce((acc, part, i) => (part ? i : acc), -1);
  if (last < 0) return '';
  const closed = text.endsWith('/') && last < 2;
  return (
    parts
      .slice(0, last + 1)
      .map((part, i) => (closed && i === last ? part.padStart(2, '0') : part))
      .join('/') + (closed ? '/' : '')
  );
};

export type ParsedDay =
  | { day: string }
  | { error: 'year' | 'invalid' }
  /** Still being typed: neither a day nor an error yet. */
  | null;

/** What the user typed -> a real day, an error once the date is complete
 * (four-digit year), or `null` while it is still being typed. */
export const parseDay = (text: string, order: DayOrder): ParsedDay => {
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(text.trim());
  if (!m) return null;
  const year = Number(m[3]);
  const [day, month] =
    order === 'dmy'
      ? [Number(m[1]), Number(m[2])]
      : [Number(m[2]), Number(m[1])];
  if (year < MIN_YEAR || year > MAX_YEAR) return { error: 'year' };
  const date = new Date(year, month - 1, day, 12);
  if (date.getMonth() !== month - 1 || date.getDate() !== day) {
    return { error: 'invalid' };
  }
  return { day: `${year}-${pad(month)}-${pad(day)}` };
};
