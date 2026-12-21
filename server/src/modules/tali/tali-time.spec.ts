import {
  formatTaliDateTime,
  parseTaliLocalDateTime,
  resolveTaliTimeZone,
  TALI_DEFAULT_TIME_ZONE,
  taliLocalToUtc,
} from "./tali-time";

describe("Tali time", () => {
  describe("resolveTaliTimeZone", () => {
    it("keeps a time zone Intl knows, as it was sent", () => {
      expect(resolveTaliTimeZone("America/New_York")).toBe("America/New_York");
      expect(resolveTaliTimeZone("Asia/Kolkata")).toBe("Asia/Kolkata");
      expect(resolveTaliTimeZone("UTC")).toBe("UTC");
    });

    it.each([
      ["none", undefined],
      ["null", null],
      ["an empty name", ""],
      ["a name Intl does not know", "Mars/Olympus_Mons"],
      ["a name that is not one", "Europe/Paris; DROP"],
    ])("falls back to Paris for %s", (_label, value) => {
      expect(resolveTaliTimeZone(value)).toBe(TALI_DEFAULT_TIME_ZONE);
      expect(TALI_DEFAULT_TIME_ZONE).toBe("Europe/Paris");
    });
  });

  describe("formatTaliDateTime", () => {
    const at = new Date("2026-12-16T09:00:00.000Z");

    it("writes the date and time in the time zone, with the zone and offset", () => {
      expect(formatTaliDateTime(at, "Europe/Paris")).toBe(
        "Wed 16 Dec 2026, 10:00 (Europe/Paris, GMT+1)",
      );
      // ICU writes the offset of UTC "GMT" or "GMT+0", by version.
      expect(formatTaliDateTime(at.toISOString(), "UTC")).toMatch(
        /^Wed 16 Dec 2026, 09:00 \(UTC, GMT(\+0)?\)$/,
      );
    });

    it("follows summer time", () => {
      expect(
        formatTaliDateTime(
          new Date("2026-07-01T09:00:00.000Z"),
          "Europe/Paris",
        ),
      ).toBe("Wed 1 Jul 2026, 11:00 (Europe/Paris, GMT+2)");
    });

    it("spells the weekday and the month out in the long style", () => {
      expect(formatTaliDateTime(at, "Europe/Paris", "long")).toBe(
        "Wednesday 16 December 2026, 10:00 (Europe/Paris, GMT+1)",
      );
    });

    it("gives null for a missing or invalid date", () => {
      expect(formatTaliDateTime(null, "Europe/Paris")).toBeNull();
      expect(formatTaliDateTime(undefined, "Europe/Paris")).toBeNull();
      expect(formatTaliDateTime("not a date", "Europe/Paris")).toBeNull();
    });
  });

  describe("parseTaliLocalDateTime", () => {
    it("reads a day, or a day and a time", () => {
      expect(parseTaliLocalDateTime("2027-01-12")).toEqual({
        year: 2027,
        month: 1,
        day: 12,
        hour: 0,
        minute: 0,
        hasTime: false,
      });
      expect(parseTaliLocalDateTime(" 2027-01-12T14:05 ")).toMatchObject({
        hour: 14,
        minute: 5,
        hasTime: true,
      });
    });

    it("refuses what is not a real day or time", () => {
      for (const value of [
        "2027-02-29",
        "2027-13-01",
        "2027-01-12 24:00",
        "2027-01-12 10:60",
        "1999-12-31",
        "12/01/2027",
        "2027-01-12 14h",
      ]) {
        expect(parseTaliLocalDateTime(value)).toBeNull();
      }
    });
  });

  describe("taliLocalToUtc", () => {
    const local = (text: string) => parseTaliLocalDateTime(text)!;

    it("reads a wall-clock time in the zone, winter and summer", () => {
      expect(
        taliLocalToUtc(local("2027-01-12 14:00"), "Europe/Paris").toISOString(),
      ).toBe("2027-01-12T13:00:00.000Z");
      expect(
        taliLocalToUtc(local("2027-07-12 14:00"), "Europe/Paris").toISOString(),
      ).toBe("2027-07-12T12:00:00.000Z");
      expect(
        taliLocalToUtc(
          local("2027-01-12 14:00"),
          "America/New_York",
        ).toISOString(),
      ).toBe("2027-01-12T19:00:00.000Z");
      expect(
        taliLocalToUtc(local("2027-01-12 14:30"), "Asia/Kolkata").toISOString(),
      ).toBe("2027-01-12T09:00:00.000Z");
    });

    it("lands a skipped time after the gap, and takes a repeated one first", () => {
      // Paris skips 02:00-03:00 on 28 March 2027 and repeats 02:00-03:00 on
      // 31 October 2027.
      expect(
        taliLocalToUtc(local("2027-03-28 02:30"), "Europe/Paris").toISOString(),
      ).toBe("2027-03-28T01:30:00.000Z");
      expect(
        taliLocalToUtc(local("2027-10-31 02:30"), "Europe/Paris").toISOString(),
      ).toBe("2027-10-31T00:30:00.000Z");
    });
  });
});
