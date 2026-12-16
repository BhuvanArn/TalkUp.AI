/** A file type recognised by its first bytes. */
export type FileSignatureKind = "pdf" | "png" | "jpeg" | "webp";

const startsWith = (buffer: Buffer, bytes: number[], offset = 0): boolean =>
  buffer.length >= offset + bytes.length &&
  bytes.every((byte, i) => buffer[offset + i] === byte);

const ascii = (text: string): number[] =>
  [...text].map((char) => char.charCodeAt(0));

/**
 * The real type of a file, from its first bytes, whatever its name or the
 * type the browser declared. Null for anything else.
 *
 * - PDF: `%PDF-`, within the first 1 024 bytes as readers allow.
 * - PNG: `89 50 4E 47 0D 0A 1A 0A`.
 * - JPEG: `FF D8 FF`.
 * - WEBP: `RIFF`, a size, then `WEBP`.
 */
export function detectFileSignature(buffer: Buffer): FileSignatureKind | null {
  if (startsWith(buffer, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) {
    return "png";
  }
  if (startsWith(buffer, [0xff, 0xd8, 0xff])) return "jpeg";
  if (
    startsWith(buffer, ascii("RIFF")) &&
    startsWith(buffer, ascii("WEBP"), 8)
  ) {
    return "webp";
  }
  const head = buffer.subarray(0, 1024).toString("latin1");
  if (head.includes("%PDF-")) return "pdf";
  return null;
}

/** An image's size, in pixels, as its header declares it. */
export interface ImageSize {
  width: number;
  height: number;
}

/** JPEG start-of-frame markers, which carry the size (not DHT, JPG, DAC). */
const isStartOfFrame = (marker: number): boolean =>
  marker >= 0xc0 &&
  marker <= 0xcf &&
  marker !== 0xc4 &&
  marker !== 0xc8 &&
  marker !== 0xcc;

const jpegSize = (buffer: Buffer): ImageSize | null => {
  let at = 2;
  while (at + 9 <= buffer.length) {
    if (buffer[at] !== 0xff) return null;
    const marker = buffer[at + 1];
    if (marker === 0xff) {
      at += 1; // fill byte
      continue;
    }
    // Markers without a length: TEM and RST0–RST7.
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      at += 2;
      continue;
    }
    if (marker === 0xd9 || marker === 0xda) return null; // end, or scan data
    if (isStartOfFrame(marker)) {
      return {
        height: buffer.readUInt16BE(at + 5),
        width: buffer.readUInt16BE(at + 7),
      };
    }
    at += 2 + buffer.readUInt16BE(at + 2);
  }
  return null;
};

const webpSize = (buffer: Buffer): ImageSize | null => {
  if (buffer.length < 30) return null;
  const chunk = buffer.toString("latin1", 12, 16);
  if (chunk === "VP8 ") {
    return {
      width: buffer.readUInt16LE(26) & 0x3fff,
      height: buffer.readUInt16LE(28) & 0x3fff,
    };
  }
  if (chunk === "VP8L") {
    const bits = buffer.readUInt32LE(21);
    return { width: (bits & 0x3fff) + 1, height: ((bits >>> 14) & 0x3fff) + 1 };
  }
  if (chunk === "VP8X") {
    return {
      width: buffer.readUIntLE(24, 3) + 1,
      height: buffer.readUIntLE(27, 3) + 1,
    };
  }
  return null;
};

/**
 * The size an image declares in its header, read without decoding it: a few
 * compressed bytes can declare a bitmap of gigabytes, which a decoder would
 * allocate before any check. Null when the header cannot be read.
 */
export function readImageSize(
  buffer: Buffer,
  kind: Exclude<FileSignatureKind, "pdf">,
): ImageSize | null {
  if (kind === "png") {
    // The IHDR chunk comes first, after the 8-byte signature.
    if (buffer.length < 24 || buffer.toString("latin1", 12, 16) !== "IHDR") {
      return null;
    }
    return { width: buffer.readUInt32BE(16), height: buffer.readUInt32BE(20) };
  }
  return kind === "jpeg" ? jpegSize(buffer) : webpSize(buffer);
}
