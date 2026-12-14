import { detectFileSignature } from "./fileSignature";

const bytes = (...values: (number | string)[]): Buffer =>
  Buffer.concat(
    values.map((value) =>
      typeof value === "string"
        ? Buffer.from(value, "latin1")
        : Buffer.from([value]),
    ),
  );

describe("detectFileSignature", () => {
  it.each([
    ["a PDF", bytes("%PDF-1.7\n"), "pdf"],
    [
      "a PDF with bytes before its header",
      bytes("\xef\xbb\xbf%PDF-1.4"),
      "pdf",
    ],
    ["a PNG", bytes(0x89, "PNG", 0x0d, 0x0a, 0x1a, 0x0a, "rest"), "png"],
    ["a JPEG", bytes(0xff, 0xd8, 0xff, 0xe0, "JFIF"), "jpeg"],
    ["a WEBP", bytes("RIFF", 0, 0, 0, 0, "WEBPVP8 "), "webp"],
  ])("recognises %s", (_label, buffer, kind) => {
    expect(detectFileSignature(buffer)).toBe(kind);
  });

  it.each([
    ["a Word file (zip)", bytes("PK", 3, 4, "word/document.xml")],
    ["plain text named .pdf", bytes("Hello, this is not a PDF")],
    ["a RIFF that is not WEBP", bytes("RIFF", 0, 0, 0, 0, "WAVEfmt ")],
    ["an empty file", Buffer.alloc(0)],
    ["a cut PNG header", bytes(0x89, "PN")],
  ])("refuses %s", (_label, buffer) => {
    expect(detectFileSignature(buffer)).toBeNull();
  });

  it("only looks for %PDF- in the first 1 024 bytes", () => {
    expect(
      detectFileSignature(
        Buffer.concat([Buffer.alloc(1024, 0x20), bytes("%PDF-1.7")]),
      ),
    ).toBeNull();
  });
});
