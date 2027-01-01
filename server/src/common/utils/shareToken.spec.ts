import { createShareToken, isShareToken } from "./shareToken";

describe("share tokens", () => {
  it("are different each time, and recognised", () => {
    const [one, two] = [createShareToken(), createShareToken()];

    expect(one).not.toBe(two);
    expect(isShareToken(one)).toBe(true);
  });

  it.each(["", "short", `${"a".repeat(42)}/`, "a".repeat(44)])(
    "are not %j",
    (value) => {
      expect(isShareToken(value)).toBe(false);
    },
  );
});
