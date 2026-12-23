/** One entry of the feed, already worded and dated for its reader. */
export type CalendarItem = {
  /** Stable across reads: a calendar updates the entry instead of adding one. */
  uid: string;
  title: string;
  /** An instant, or `YYYY-MM-DD` for a whole day (last day included). */
  start: Date | string;
  end?: Date | string | null;
  location?: string | null;
  description?: string | null;
  updatedAt: Date;
};

const DAY_MS = 24 * 60 * 60 * 1000;

const utcStamp = (date: Date) =>
  date
    .toISOString()
    .replace(/\.\d{3}/, "")
    .replace(/[-:]/g, "");

const dayStamp = (day: string) => day.replace(/-/g, "");

/** iCalendar ends a whole-day entry on the day after its last one. */
const dayAfter = (day: string) =>
  new Date(Date.parse(`${day}T00:00:00Z`) + DAY_MS).toISOString().slice(0, 10);

/** Escapes a TEXT value (RFC 5545, 3.3.11) and drops control characters. */
const text = (value: string) =>
  value
    .replace(/\r\n?/g, "\n")
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, " ")
    .replace(/[\\;,]/g, (char) => `\\${char}`)
    .replace(/\n/g, "\\n");

/** Folds a line at 75 bytes (RFC 5545, 3.1), never inside a character. */
const fold = (line: string): string => {
  const parts: string[] = [];
  let part = "";
  let bytes = 0;
  for (const char of line) {
    const size = Buffer.byteLength(char);
    if (bytes + size > 75) {
      parts.push(part);
      // The space that marks a continuation counts in its line.
      part = " ";
      bytes = 1;
    }
    part += char;
    bytes += size;
  }
  return [...parts, part].join("\r\n");
};

const entry = (item: CalendarItem): string[] => {
  const lines = [
    "BEGIN:VEVENT",
    `UID:${item.uid}`,
    `DTSTAMP:${utcStamp(item.updatedAt)}`,
    `LAST-MODIFIED:${utcStamp(item.updatedAt)}`,
  ];
  if (typeof item.start === "string") {
    const lastDay = typeof item.end === "string" ? item.end : item.start;
    lines.push(
      `DTSTART;VALUE=DATE:${dayStamp(item.start)}`,
      `DTEND;VALUE=DATE:${dayStamp(dayAfter(lastDay))}`,
      // A whole day is a reminder: it must not mark the person as busy.
      "TRANSP:TRANSPARENT",
    );
  } else {
    lines.push(`DTSTART:${utcStamp(item.start)}`);
    // An end must come after the start, or a reader may refuse the entry.
    if (item.end instanceof Date && item.end > item.start) {
      lines.push(`DTEND:${utcStamp(item.end)}`);
    }
  }
  lines.push(`SUMMARY:${text(item.title)}`);
  if (item.location) lines.push(`LOCATION:${text(item.location)}`);
  if (item.description) lines.push(`DESCRIPTION:${text(item.description)}`);
  lines.push("END:VEVENT");
  return lines;
};

/** An iCalendar file (RFC 5545) that calendar services can subscribe to. */
export const buildCalendar = (name: string, items: CalendarItem[]): string =>
  [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//TalkUp//Agenda//EN",
    "CALSCALE:GREGORIAN",
    `NAME:${text(name)}`,
    `X-WR-CALNAME:${text(name)}`,
    // Asked of the reader, which may come less often (Google: up to a day).
    "REFRESH-INTERVAL;VALUE=DURATION:PT1H",
    "X-PUBLISHED-TTL:PT1H",
    ...items.flatMap(entry),
    "END:VCALENDAR",
  ]
    .map((line) => `${fold(line)}\r\n`)
    .join("");
