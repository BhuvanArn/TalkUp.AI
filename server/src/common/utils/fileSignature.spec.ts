import { createCanvas } from "@napi-rs/canvas";

import { detectFileSignature, readImageSize } from "./fileSignature";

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

describe("readImageSize", () => {
  const canvas = (width: number, height: number) => {
    const c = createCanvas(width, height);
    const context = c.getContext("2d");
    context.fillStyle = "#336699";
    context.fillRect(0, 0, width, height);
    return c;
  };

  it("reads a PNG's IHDR", () => {
    expect(readImageSize(canvas(31, 17).toBuffer("image/png"), "png")).toEqual({
      width: 31,
      height: 17,
    });
  });

  it("reads a JPEG's start of frame, past the other segments", async () => {
    const jpeg = await canvas(640, 480).encode("jpeg", 80);
    expect(readImageSize(jpeg, "jpeg")).toEqual({ width: 640, height: 480 });
  });

  it("reads a WEBP the canvas writes", async () => {
    const webp = await canvas(300, 200).encode("webp", 80);
    expect(readImageSize(webp, "webp")).toEqual({ width: 300, height: 200 });
  });

  const webpChunk = (chunk: string): Buffer => {
    const header = Buffer.alloc(30);
    header.write("RIFF", 0, "latin1");
    header.write("WEBP", 8, "latin1");
    header.write(chunk, 12, "latin1");
    return header;
  };

  it("reads a lossy WEBP (VP8)", () => {
    const vp8 = webpChunk("VP8 ");
    vp8.writeUInt16LE(640, 26);
    vp8.writeUInt16LE(480 | 0xc000, 28); // the top 2 bits are a scale
    expect(readImageSize(vp8, "webp")).toEqual({ width: 640, height: 480 });
  });

  it("reads a lossless WEBP (VP8L)", () => {
    const vp8l = webpChunk("VP8L");
    vp8l.writeUInt32LE((640 - 1) | ((480 - 1) << 14), 21);
    expect(readImageSize(vp8l, "webp")).toEqual({ width: 640, height: 480 });
  });

  it("reads an extended WEBP (VP8X)", () => {
    const vp8x = webpChunk("VP8X");
    vp8x.writeUIntLE(9999, 24, 3);
    vp8x.writeUIntLE(4999, 27, 3);
    expect(readImageSize(vp8x, "webp")).toEqual({ width: 10000, height: 5000 });
  });

  it("reads the size a header declares, without decoding the image", () => {
    const png = canvas(4, 4).toBuffer("image/png");
    png.writeUInt32BE(30_000, 16);
    png.writeUInt32BE(30_000, 20);
    expect(readImageSize(png, "png")).toEqual({
      width: 30_000,
      height: 30_000,
    });
  });

  it.each([
    ["a PNG without IHDR", bytes(0x89, "PNG\r\n", 0x1a, "\nxxxxNOPE"), "png"],
    ["a JPEG cut short", bytes(0xff, 0xd8, 0xff, 0xe0, 0x00), "jpeg"],
    [
      "a JPEG whose scan comes first",
      bytes(0xff, 0xd8, 0xff, 0xda, 0, 8, "abcdefgh"),
      "jpeg",
    ],
    [
      "a JPEG off its markers",
      bytes(0xff, 0xd8, 0x00, 0x01, "abcdefghij"),
      "jpeg",
    ],
    [
      "an unknown WEBP chunk",
      Buffer.concat([bytes("RIFF", 0, 0, 0, 0, "WEBPVP9 "), Buffer.alloc(20)]),
      "webp",
    ],
    ["a WEBP cut short", bytes("RIFF", 0, 0, 0, 0, "WEBPVP8 "), "webp"],
  ] as const)("is null for %s", (_, buffer, kind) => {
    expect(readImageSize(buffer, kind)).toBeNull();
  });

  it("skips JPEG fill bytes and markers without a length", () => {
    const jpeg = bytes(
      0xff,
      0xd8,
      0xff,
      0xff, // fill
      0xff,
      0xd0, // RST0
      0xff,
      0xc0,
      0x00,
      0x11,
      0x08,
      0x00,
      0x20,
      0x00,
      0x40,
      "rest of frame",
    );
    expect(readImageSize(jpeg, "jpeg")).toEqual({ width: 64, height: 32 });
  });
});
