import type * as PdfJs from "pdfjs-dist/legacy/build/pdf.mjs";

import { MAX_LLM_INPUT_CHARS } from "./groqExtraction";

/** Pages read at most: a CV or a job offer fits in far fewer. */
export const MAX_PDF_TEXT_PAGES = 20;

export type PdfJsModule = typeof PdfJs;
let pdfjs: PdfJsModule | undefined;

/**
 * Loads pdf.js once. It ships as ES modules only, and this server compiles to
 * CommonJS: Node (22.12+) can `require()` an ES module, but Jest replaces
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

/**
 * Returns the text layer of a PDF, trimmed. A PDF made only of images (a scan,
 * a photo) has no text layer and gives an empty string.
 *
 * Reads at most {@link MAX_PDF_TEXT_PAGES} pages, and stops once there is more
 * text than the LLM will read, so a large upload costs no more than a CV.
 * Throws whatever pdf.js throws for a file it cannot open (not a PDF, broken
 * structure, password).
 */
export async function readPdfText(buffer: Buffer): Promise<string> {
  const task = loadPdfJs().getDocument({
    // pdf.js takes ownership of the bytes it is given: pass a copy.
    data: new Uint8Array(buffer),
    // Text only: no font is loaded for display.
    disableFontFace: true,
    // Errors only: missing standard fonts and similar warnings are noise here.
    verbosity: 0,
  });
  try {
    const doc = await task.promise;
    const pages = Math.min(doc.numPages, MAX_PDF_TEXT_PAGES);
    let text = "";
    for (let n = 1; n <= pages && text.length < MAX_LLM_INPUT_CHARS; n++) {
      const page = await doc.getPage(n);
      const content = await page.getTextContent();
      for (const item of content.items) {
        if ("str" in item) text += item.str + (item.hasEOL ? "\n" : "");
      }
      text += "\n";
      page.cleanup();
    }
    return text.trim();
  } finally {
    await task.destroy();
  }
}
