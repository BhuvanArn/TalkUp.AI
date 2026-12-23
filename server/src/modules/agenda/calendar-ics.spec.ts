import { buildCalendar, CalendarItem } from "./calendar-ics";

const item = (over: Partial<CalendarItem> = {}): CalendarItem => ({
  uid: "event-1@talkup",
  title: "Call",
  start: new Date("2027-01-05T09:00:00.000Z"),
  end: new Date("2027-01-05T09:30:00.000Z"),
  updatedAt: new Date("2026-12-20T08:00:00.000Z"),
  ...over,
});

/** What a reader sees once the folded lines are joined again. */
const unfold = (ics: string) => ics.replace(/\r\n /g, "").split("\r\n");

describe("buildCalendar", () => {
  it("writes a whole calendar with CRLF lines", () => {
    const ics = buildCalendar("TalkUp", [item()]);

    expect(ics.startsWith("BEGIN:VCALENDAR\r\nVERSION:2.0\r\n")).toBe(true);
    expect(ics.endsWith("END:VEVENT\r\nEND:VCALENDAR\r\n")).toBe(true);
    expect(ics.replace(/\r\n/g, "")).not.toMatch(/[\r\n]/);
  });

  it("writes a timed event in UTC", () => {
    const lines = unfold(buildCalendar("TalkUp", [item()]));

    expect(lines).toContain("UID:event-1@talkup");
    expect(lines).toContain("DTSTAMP:20261220T080000Z");
    expect(lines).toContain("DTSTART:20270105T090000Z");
    expect(lines).toContain("DTEND:20270105T093000Z");
  });

  it("writes no end for an event that has none", () => {
    expect(buildCalendar("TalkUp", [item({ end: null })])).not.toContain(
      "DTEND",
    );
  });

  it("writes no end that comes before the start", () => {
    const end = new Date("2027-01-05T08:00:00.000Z");

    expect(buildCalendar("TalkUp", [item({ end })])).not.toContain("DTEND");
  });

  it("ends a whole day on the day after, across a month", () => {
    const lines = unfold(
      buildCalendar("TalkUp", [
        item({ start: "2027-01-30", end: "2027-01-31" }),
      ]),
    );

    expect(lines).toContain("DTSTART;VALUE=DATE:20270130");
    expect(lines).toContain("DTEND;VALUE=DATE:20270201");
  });

  it("escapes text, so a title cannot add a line or a property", () => {
    const lines = unfold(
      buildCalendar("TalkUp", [
        item({
          title: "A, b; c\\d\r\nATTENDEE:x",
          location: "Paris, 9e",
          description: "One\nTwo\u0007",
        }),
      ]),
    );

    expect(lines).toContain("SUMMARY:A\\, b\\; c\\\\d\\nATTENDEE:x");
    expect(lines).toContain("LOCATION:Paris\\, 9e");
    expect(lines).toContain("DESCRIPTION:One\\nTwo ");
  });

  it("folds long lines at 75 bytes without cutting a character", () => {
    const title = "Entretien d’été 🎤 ".repeat(12).trim();
    const ics = buildCalendar("TalkUp", [item({ title })]);

    for (const line of ics.split("\r\n")) {
      expect(Buffer.byteLength(line)).toBeLessThanOrEqual(75);
      expect(line).not.toContain("\uFFFD");
    }
    expect(unfold(ics)).toContain(`SUMMARY:${title}`);
  });
});
