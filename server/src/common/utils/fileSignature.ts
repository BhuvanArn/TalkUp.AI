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
