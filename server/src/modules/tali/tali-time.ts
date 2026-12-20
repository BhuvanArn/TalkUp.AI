/** The time zone used when the client sends none, or one Node does not know. */
export const TALI_DEFAULT_TIME_ZONE = "Europe/Paris";

/** Shape of an IANA time zone name, checked before `Intl` is asked. */
export const TALI_TIME_ZONE_PATTERN = /^[A-Za-z][A-Za-z0-9_+\-/]{0,63}$/;

/**
 * The time zone to write dates in: the client's, as it sent it, when `Intl`
 * knows it; Paris otherwise. (`resolvedOptions()` is not used: it would turn
 * "Asia/Kolkata" into its legacy alias "Asia/Calcutta".)
 */
export const resolveTaliTimeZone = (timeZone?: string | null): string => {
  if (!timeZone || !TALI_TIME_ZONE_PATTERN.test(timeZone)) {
    return TALI_DEFAULT_TIME_ZONE;
  }
  try {
    // Throws a RangeError when Intl does not know the zone.
    new Date(0).toLocaleString("en-GB", { timeZone });
    return timeZone;
  } catch {
    return TALI_DEFAULT_TIME_ZONE;
  }
};

const parts = (
  date: Date,
  timeZone: string,
  style: "long" | "short",
): Record<string, string> => {
  const format = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    weekday: style,
    day: "numeric",
    month: style,
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    timeZoneName: "shortOffset",
  });
  const out: Record<string, string> = {};
  for (const part of format.formatToParts(date)) out[part.type] = part.value;
  return out;
};

/**
 * A date and time in the user's time zone, with the zone and its offset:
 * "Wed 16 Dec 2026, 10:00 (Europe/Paris, GMT+1)". `long` spells the weekday
 * and the month out. Null for a missing or invalid date.
 */
export const formatTaliDateTime = (
  value: Date | string | null | undefined,
  timeZone: string,
  style: "long" | "short" = "short",
): string | null => {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  const p = parts(date, timeZone, style);
  return `${p.weekday} ${p.day} ${p.month} ${p.year}, ${p.hour}:${p.minute} (${timeZone}, ${p.timeZoneName})`;
};

/**
 * The calendar day of an instant in the time zone: "2026-12-16", compared as
 * a string. Built from the parts, not from a locale's pattern, which CLDR has
 * changed before (`en-CA` once gave `M/d/yyyy`).
 */
export const taliDayKey = (date: Date, timeZone: string): string => {
  const out: Record<string, string> = {};
  const format = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  for (const part of format.formatToParts(date)) out[part.type] = part.value;
  return `${out.year}-${out.month}-${out.day}`;
};

/**
 * An application's interview date, which is a calendar day: the user picks a
 * day, never a time, and the instant stored for it (local midnight, or noon
 * from the CV analysis) means nothing. Written as the day alone, and placed
 * against today in the user's time zone, so it stays upcoming all day long:
 * "Wed 16 Dec 2026 (today)". Null for a missing or invalid date.
 */
export const formatTaliInterviewDay = (
  value: Date | string | null | undefined,
  timeZone: string,
  now: Date = new Date(),
): string | null => {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  const p = parts(date, timeZone, "short");
  const day = taliDayKey(date, timeZone);
  const today = taliDayKey(now, timeZone);
  const when = day < today ? "past" : day === today ? "today" : "upcoming";
  return `${p.weekday} ${p.day} ${p.month} ${p.year} (${when})`;
};
