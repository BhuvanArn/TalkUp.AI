import {
  formatTaliDateTime,
  resolveTaliTimeZone,
  TALI_DEFAULT_TIME_ZONE,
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
});
