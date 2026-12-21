import { dirname, join, sep } from "path";
import type * as PdfJs from "pdfjs-dist/legacy/build/pdf.mjs";

import { MAX_LLM_INPUT_CHARS } from "./groqExtraction";

/** Pages read at most: a CV or a job offer fits in far fewer. */
export const MAX_PDF_TEXT_PAGES = 20;

/**
 * Largest embedded image pdf.js decodes, in pixels: a 300 DPI A4 page is 8.7
 * million. A few bytes of a compressed image can declare a far larger one,
 * which would be allocated on the server's main thread (pdf.js has no worker
 * thread in Node). A larger image is skipped.
 */
export const MAX_PDF_IMAGE_PIXELS = 40_000_000;

export type PdfJsModule = typeof PdfJs;
let pdfjs: PdfJsModule | undefined;

/**
 * Loads pdf.js once. It ships as ES modules only, and this server compiles to
 * CommonJS: Node (22.13+, which pdfjs-dist requires) can `require()` an ES module, but Jest replaces
 * `require` and `node:module` with its own loader, which cannot. Node's own
 * `createRequire`, reached through `process.getBuiltinModule`, works in both.
 */
export function loadPdfJs(): PdfJsModule {
  if (!pdfjs) {
    const { createRequire } = process.getBuiltinModule(
      "node:module",
    ) as typeof import("node:module");
    pdfjs = createRequire(__filename)(
      "pdfjs-dist/legacy/build/pdf.mjs",
    ) as PdfJsModule;
  }
  return pdfjs;
}

/** A folder of the pdfjs-dist package, as the URL with a trailing slash pdf.js wants. */
export function pdfJsFolder(name: string): string {
  const root = dirname(require.resolve("pdfjs-dist/package.json"));
  return `${join(root, name).split(sep).join("/")}/`;
}

/**
 * Opens a PDF with pdf.js, for its text or to render it. The folders let it
 * decode what a scanner writes (JBIG2 and JPEG 2000 images in `wasm/`, CMYK
 * colours in `iccs/`), draw the standard fonts and read CJK text: without
 * them, such images are dropped and a scan renders blank.
 */
export function openPdf(buffer: Buffer): PdfJs.PDFDocumentLoadingTask {
  return loadPdfJs().getDocument({
    // pdf.js takes ownership of the bytes it is given: pass a copy.
    data: new Uint8Array(buffer),
    wasmUrl: pdfJsFolder("wasm"),
    iccUrl: pdfJsFolder("iccs"),
    standardFontDataUrl: pdfJsFolder("standard_fonts"),
    cMapUrl: pdfJsFolder("cmaps"),
    cMapPacked: true,
    maxImageSize: MAX_PDF_IMAGE_PIXELS,
    // Errors only: warnings about fonts and images are noise here.
    verbosity: 0,
  });
}

/**
 * Returns the text layer of a PDF, trimmed. A PDF made only of images (a scan,
 * a photo) has no text layer and gives an empty string.
 *
 * Reads at most {@link MAX_PDF_TEXT_PAGES} pages, and stops once there is more
 * text than the LLM will read (`maxChars`), so a large upload costs no more
 * than a CV. Throws whatever pdf.js throws for a file it cannot open (not a
 * PDF, broken structure, password).
 */
export async function readPdfText(
  buffer: Buffer,
  maxChars = MAX_LLM_INPUT_CHARS,
): Promise<string> {
  return (await readPdf(buffer, maxChars)).text;
}

/**
 * The text layer of a PDF, as {@link readPdfText}, with its number of pages.
 * `maxPages`: a PDF with more pages is not read at all (`text` is empty).
 * `signal`: once aborted, no further page is read, so a caller that stopped
 * waiting does not leave pdf.js working.
 */
export async function readPdf(
  buffer: Buffer,
  maxChars = MAX_LLM_INPUT_CHARS,
  maxPages = Infinity,
  signal?: AbortSignal,
): Promise<{ text: string; pages: number }> {
  const task = openPdf(buffer);
  try {
    const doc = await task.promise;
    if (doc.numPages > maxPages) return { text: "", pages: doc.numPages };
    const pages = Math.min(doc.numPages, MAX_PDF_TEXT_PAGES);
    let text = "";
    for (
      let n = 1;
      n <= pages && text.length < maxChars && !signal?.aborted;
      n++
    ) {
      const page = await doc.getPage(n);
      const content = await page.getTextContent();
      for (const item of content.items) {
        if ("str" in item) text += item.str + (item.hasEOL ? "\n" : "");
      }
      text += "\n";
      page.cleanup();
    }
    return { text: text.trim(), pages: doc.numPages };
  } finally {
    await task.destroy();
  }
}
