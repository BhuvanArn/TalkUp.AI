import { cleanPastedText } from "./pastedText";

describe("cleanPastedText", () => {
  it("unifies line breaks and trims each line", () => {
    expect(cleanPastedText("  Backend engineer \r\n  Paris\rCDI  ")).toBe(
      "Backend engineer\nParis\nCDI",
    );
  });

  it("drops control and invisible characters but keeps the words", () => {
    expect(
      cleanPastedText("Dev\u0000Ops\u200B engineer\u202E at\uFEFF Qonto\u0007"),
    ).toBe("DevOps engineer at Qonto");
  });

  it("turns tabs and no-break spaces into single spaces", () => {
    expect(cleanPastedText("Salaire\t:\u00A045\u202Fk€   brut")).toBe(
      "Salaire : 45 k€ brut",
    );
  });

  it("keeps at most one blank line in a row", () => {
    expect(cleanPastedText("Missions\n\n\n\n\n- Build\n \n \n- Run")).toBe(
      "Missions\n\n- Build\n\n- Run",
    );
  });

  it("composes accents into single characters", () => {
    expect(cleanPastedText("Ingénieur")).toBe("Ingénieur");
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
