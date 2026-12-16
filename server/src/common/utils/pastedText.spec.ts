import { cleanPastedText } from "./pastedText";

describe("cleanPastedText", () => {
  it("unifies line breaks and trims each line", () => {
    expect(cleanPastedText("  Backend engineer \r\n  Paris\rCDI  ")).toBe(
      "Backend engineer\nParis\nCDI",
    );
  });

  it("turns form feeds and other line breaks into line breaks", () => {
    expect(cleanPastedText("page one\fpage two")).toBe("page one\npage two");
    expect(cleanPastedText("a\u000Bb\u0085c\u2028d\u2029e")).toBe(
      "a\nb\nc\nd\ne",
    );
  });

  it("drops control and invisible characters but keeps the words", () => {
    expect(
      cleanPastedText(
        "Dev\u0000Ops\u200B engineer\u202E at\uFEFF Qonto\u0007\u009F",
      ),
    ).toBe("DevOps engineer at Qonto");
  });

  it("drops bidi isolates and marks", () => {
    expect(cleanPastedText("\u2066Qonto\u2069 \u200EParis\u200F")).toBe(
      "Qonto Paris",
    );
  });

  it("keeps ZWNJ and ZWJ, which words and emoji need", () => {
    expect(
      cleanPastedText("\u0645\u06CC\u200C\u062E\u0648\u0627\u0647\u0645"),
    ).toBe("\u0645\u06CC\u200C\u062E\u0648\u0627\u0647\u0645");
    expect(cleanPastedText("\uD83D\uDC69\u200D\uD83D\uDCBB dev")).toBe(
      "\uD83D\uDC69\u200D\uD83D\uDCBB dev",
    );
  });

  it("turns tabs and no-break spaces into single spaces", () => {
    expect(cleanPastedText("Salaire\t:\u00A045\u202Fk\u20AC   brut")).toBe(
      "Salaire : 45 k\u20AC brut",
    );
  });

  it("keeps at most one blank line in a row", () => {
    expect(cleanPastedText("Missions\n\n\n\n\n- Build\n \n \n- Run")).toBe(
      "Missions\n\n- Build\n\n- Run",
    );
  });

  it("composes accents into single characters", () => {
    expect(cleanPastedText("Inge\u0301nieur")).toBe("Ing\u00E9nieur");
  });

  it("leaves markup as text", () => {
    expect(cleanPastedText("<b>Lead</b> <script>x</script>")).toBe(
      "<b>Lead</b> <script>x</script>",
    );
  });

  it("returns an empty string for whitespace only", () => {
    expect(cleanPastedText(" \n\t\u200B ")).toBe("");
  });
});
