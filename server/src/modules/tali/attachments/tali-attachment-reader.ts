import { createCanvas, loadImage } from "@napi-rs/canvas";

import {
  detectFileSignature,
  FileSignatureKind,
  readImageSize,
} from "@common/utils/fileSignature";
import { MAX_OCR_PAGES, ocrImage, ocrPdf } from "@common/utils/pdfOcr";
import { readPdf } from "@common/utils/pdfText";

import {
  TaliAttachmentKind,
  TaliAttachmentReadBy,
} from "@entities/taliAttachment.entity";

import {
  TALI_ATTACHMENT_MAX_CHARS,
  TALI_ATTACHMENT_MAX_PDF_PAGES,
  TALI_ATTACHMENT_MIN_TEXT_CHARS,
  TALI_ATTACHMENT_READ_TIMEOUT_MS,
  TALI_IMAGE_MAX_PIXELS,
  TALI_IMAGE_MAX_SIDE_PX,
} from "../tali.config";

/**
 * Why a file was refused, as the web translates it (§8). A closed list: the
 * upload answers one per refused file, without blocking the others.
 */
export const TALI_FILE_ERROR = {
  TOO_LARGE: "file.too_large",
  TOO_MANY: "file.too_many",
  TYPE_UNSUPPORTED: "file.type_unsupported",
  TOO_MANY_PAGES: "pdf.too_many_pages",
  UNREADABLE: "file.unreadable",
  IMAGE_UNREADABLE: "image.unreadable",
  IMAGE_TOO_LARGE: "image.too_large",
} as const;

export type TaliFileErrorCode =
  (typeof TALI_FILE_ERROR)[keyof typeof TALI_FILE_ERROR];

export class TaliFileError extends Error {
  constructor(public readonly code: TaliFileErrorCode) {
    super(code);
    this.name = "TaliFileError";
  }
}

/** What was read from a file. Its bytes are not kept. */
export interface TaliFileRead {
  kind: TaliAttachmentKind;
  pages: number | null;
  /** Pages read, when fewer than `pages`. */
  pagesRead: number | null;
  readBy: TaliAttachmentReadBy;
  truncated: boolean;
  text: string;
}

/**
 * Describes an image (a re-encoded JPEG) with the vision model. Null when no
 * model is set, the budget is spent or the call failed: the image is then
 * read by OCR.
 */
export type TaliDescribeImage = (
  jpeg: Buffer,
  signal: AbortSignal,
) => Promise<string | null>;

/** The text without its blank edges, cut at the cap. */
const cap = (text: string): { text: string; truncated: boolean } => {
  const trimmed = text.trim();
  return trimmed.length > TALI_ATTACHMENT_MAX_CHARS
    ? { text: trimmed.slice(0, TALI_ATTACHMENT_MAX_CHARS), truncated: true }
    : { text: trimmed, truncated: false };
};

/** Images decoded at once, server-wide: each can take 200 MB (50 MP RGBA). */
export const MAX_CONCURRENT_DECODES = 2;

let activeDecodes = 0;
const waitingDecodes: Array<() => void> = [];

/**
 * Runs `work` once fewer than {@link MAX_CONCURRENT_DECODES} images are being
 * decoded: the header check caps one bitmap, this caps how many are in memory.
 */
async function withDecodeSlot<T>(work: () => Promise<T>): Promise<T> {
  if (activeDecodes < MAX_CONCURRENT_DECODES) activeDecodes++;
  else await new Promise<void>((resolve) => waitingDecodes.push(resolve));
  try {
    return await work();
  } finally {
    const next = waitingDecodes.shift();
    if (next) next();
    else activeDecodes--;
  }
}

/**
 * Re-encodes an image as a JPEG at most 2 000 px on its long side: that drops
 * its metadata (EXIF, GPS position) and keeps it under the provider's
 * size for an image sent inline. Throws for bytes that do not decode.
 */
export async function reencodeImage(buffer: Buffer): Promise<Buffer> {
  const image = await loadImage(buffer);
  const scale = Math.min(
    1,
    TALI_IMAGE_MAX_SIDE_PX / Math.max(image.width, image.height),
  );
  const width = Math.max(1, Math.round(image.width * scale));
  const height = Math.max(1, Math.round(image.height * scale));
  const canvas = createCanvas(width, height);
  const context = canvas.getContext("2d");
  // A transparent PNG would turn black in a JPEG.
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, width, height);
  context.drawImage(image, 0, 0, width, height);
  return canvas.encode("jpeg", 85);
}

const readPdfFile = async (
  buffer: Buffer,
  signal: AbortSignal,
  timeLeft: () => number,
): Promise<TaliFileRead> => {
  let layer: { text: string; pages: number };
  try {
    layer = await readPdf(
      buffer,
      TALI_ATTACHMENT_MAX_CHARS,
      TALI_ATTACHMENT_MAX_PDF_PAGES,
      signal,
    );
  } catch {
    // Not a PDF after all, broken, or protected by a password.
    throw new TaliFileError(TALI_FILE_ERROR.UNREADABLE);
  }
  if (layer.pages > TALI_ATTACHMENT_MAX_PDF_PAGES) {
    throw new TaliFileError(TALI_FILE_ERROR.TOO_MANY_PAGES);
  }

  if (layer.text.length >= TALI_ATTACHMENT_MIN_TEXT_CHARS) {
    return {
      kind: TaliAttachmentKind.PDF,
      pages: layer.pages,
      pagesRead: null,
      readBy: TaliAttachmentReadBy.TEXT,
      ...cap(layer.text),
    };
  }

  // A scan: OCR, on the first pages only, within the file's time.
  let ocrText = "";
  try {
    ocrText = await ocrPdf(buffer, timeLeft(), TALI_ATTACHMENT_MAX_CHARS);
  } catch {
    // Timed out or failed: what the text layer had, if anything.
  }
  const best = ocrText.length > layer.text.length ? ocrText : layer.text;
  if (!best.trim()) throw new TaliFileError(TALI_FILE_ERROR.UNREADABLE);
  const byOcr = best === ocrText;
  return {
    kind: TaliAttachmentKind.PDF,
    pages: layer.pages,
    pagesRead: byOcr && layer.pages > MAX_OCR_PAGES ? MAX_OCR_PAGES : null,
    readBy: byOcr ? TaliAttachmentReadBy.OCR : TaliAttachmentReadBy.TEXT,
    ...cap(best),
  };
};

const readImageFile = async (
  buffer: Buffer,
  kind: Exclude<FileSignatureKind, "pdf">,
  describe: TaliDescribeImage,
  signal: AbortSignal,
  timeLeft: () => number,
): Promise<TaliFileRead> => {
  // Checked before decoding, which would allocate the whole bitmap.
  const size = readImageSize(buffer, kind);
  if (!size || size.width === 0 || size.height === 0) {
    throw new TaliFileError(TALI_FILE_ERROR.UNREADABLE);
  }
  if (size.width * size.height > TALI_IMAGE_MAX_PIXELS) {
    throw new TaliFileError(TALI_FILE_ERROR.IMAGE_TOO_LARGE);
  }

  let jpeg: Buffer;
  try {
    jpeg = await withDecodeSlot(() => reencodeImage(buffer));
  } catch {
    throw new TaliFileError(TALI_FILE_ERROR.UNREADABLE);
  }

  const image = (readBy: TaliAttachmentReadBy, text: string): TaliFileRead => ({
    kind: TaliAttachmentKind.IMAGE,
    pages: null,
    pagesRead: null,
    readBy,
    ...cap(text),
  });

  const description = await describe(jpeg, signal).catch(() => null);
  if (description?.trim()) {
    return image(TaliAttachmentReadBy.VISION, description);
  }

  // No vision model, or it failed: the image's text, read locally.
  let text = "";
  try {
    text = await ocrImage(jpeg, timeLeft());
  } catch {
    // Timed out or failed.
  }
  if (!text.trim()) throw new TaliFileError(TALI_FILE_ERROR.IMAGE_UNREADABLE);
  return image(TaliAttachmentReadBy.OCR, text);
};

/**
 * Reads one file for Tali, within {@link TALI_ATTACHMENT_READ_TIMEOUT_MS}.
 *
 * The type is the real one, from the first bytes, never the name or the type
 * the browser declared. A PDF gives its text layer, or its first pages by OCR
 * when it is a scan; an image is re-encoded (metadata dropped), described by
 * the vision model, or read by OCR when the model is missing or fails. An
 * image larger than {@link TALI_IMAGE_MAX_PIXELS} is refused from its header.
 * When time is up, the text layer stops at the next page. Throws
 * a {@link TaliFileError} for a file Tali cannot read. Nothing is logged here:
 * the caller logs lengths and codes, never content.
 */
export async function readTaliFile(
  buffer: Buffer,
  describe: TaliDescribeImage,
  timeoutMs: number = TALI_ATTACHMENT_READ_TIMEOUT_MS,
): Promise<TaliFileRead> {
  const signature = detectFileSignature(buffer);
  if (!signature) throw new TaliFileError(TALI_FILE_ERROR.TYPE_UNSUPPORTED);

  const started = Date.now();
  const timeLeft = () => Math.max(1, timeoutMs - (Date.now() - started));
  const abort = new AbortController();
  let timer: NodeJS.Timeout | undefined;
  const timeUp = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      abort.abort();
      reject(new TaliFileError(TALI_FILE_ERROR.UNREADABLE));
    }, timeoutMs);
  });
  timeUp.catch(() => undefined);

  try {
    const reading =
      signature === "pdf"
        ? readPdfFile(buffer, abort.signal, timeLeft)
        : readImageFile(buffer, signature, describe, abort.signal, timeLeft);
    return await Promise.race([reading, timeUp]);
  } finally {
    clearTimeout(timer);
  }
}
