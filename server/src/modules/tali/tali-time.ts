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

/** A wall-clock date and time, with no time zone yet. */
export interface TaliLocalDateTime {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
}

/** Minutes the time zone is ahead of UTC at this instant. */
const offsetMinutes = (instant: number, timeZone: string): number => {
  const out: Record<string, string> = {};
  const format = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });
  for (const part of format.formatToParts(new Date(instant))) {
    out[part.type] = part.value;
  }
  const asUtc = Date.UTC(
    Number(out.year),
    Number(out.month) - 1,
    Number(out.day),
    Number(out.hour),
    Number(out.minute),
  );
  return Math.round((asUtc - instant) / 60_000);
};

/**
 * The instant a wall-clock time stands for in the time zone. A time the
 * clocks skip (spring forward) is shifted forward by the gap (02:30 in Paris
 * becomes 03:30); one they repeat (fall back) takes its first occurrence.
 */
export const taliLocalToUtc = (
  local: TaliLocalDateTime,
  timeZone: string,
): Date => {
  const wall = Date.UTC(
    local.year,
    local.month - 1,
    local.day,
    local.hour,
    local.minute,
  );
  // The zone's offsets a day before and a day after: a change of offset
  // (summer time) falls between them at most once.
  const day = 24 * 60 * 60_000;
  const before = wall - offsetMinutes(wall - day, timeZone) * 60_000;
  const after = wall - offsetMinutes(wall + day, timeZone) * 60_000;
  // The instants that show this wall-clock time in the zone: two when the
  // clocks repeat it, none when they skip it. With none, the time is read
  // with the offset from before the gap, which lands after it.
  const showing = [before, after].filter(
    (instant) => instant + offsetMinutes(instant, timeZone) * 60_000 === wall,
  );
  return new Date(showing.length ? Math.min(...showing) : before);
};

const LOCAL_DATE_TIME = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2}))?$/;

/**
 * `YYYY-MM-DD` or `YYYY-MM-DD HH:mm` (a `T` works too), as the model writes a
 * date in the user's time zone. Null when it is not one, or not a real day
 * or time (2026-02-30, 24:00). `hasTime` tells the two forms apart.
 */
export const parseTaliLocalDateTime = (
  value: string,
): (TaliLocalDateTime & { hasTime: boolean }) | null => {
  const match = LOCAL_DATE_TIME.exec(value.trim());
  if (!match) return null;
  const [year, month, day] = [match[1], match[2], match[3]].map(Number);
  const hasTime = match[4] !== undefined;
  const hour = hasTime ? Number(match[4]) : 0;
  const minute = hasTime ? Number(match[5]) : 0;
  const check = new Date(Date.UTC(year, month - 1, day));
  if (
    year < 2000 ||
    year > 2100 ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day ||
    hour > 23 ||
    minute > 59
  ) {
    return null;
  }
  return { year, month, day, hour, minute, hasTime };
};
