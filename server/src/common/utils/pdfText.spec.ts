import { existsSync, readFileSync } from "fs";
import { join } from "path";

import { MAX_LLM_INPUT_CHARS } from "./groqExtraction";
import {
  MAX_PDF_TEXT_PAGES,
  pdfJsFolder,
  readPdf,
  readPdfText,
} from "./pdfText";
import { textPdf } from "../../test/utils/text-pdf";

/** Real PDFs printed by Chromium (Playwright `page.pdf()`), see the README. */
const fixture = (name: string) =>
  readFileSync(join(__dirname, "../../../test/fixtures/pdf", name));

// The first test loads pdf.js, which can pass the 5 s default when the OCR
// spec keeps every core busy alongside.
jest.setTimeout(30_000);

describe("readPdfText", () => {
  it("reads the text layer of a PDF", async () => {
    await expect(readPdfText(fixture("chromium-cv.pdf"))).resolves.toContain(
      "Backend engineer, five years of Go and TypeScript.",
    );
  });

  // pdf-parse-debugging-disabled 1.1.1 rejected these three valid PDFs with
  // "bad XRef entry" (#219), and the user was told the file was not a PDF.
  // The image-only one stands for a scan: valid, with no text layer.
  it.each([
    ["chromium-one-word.pdf", "Offer"],
    ["chromium-blank-page.pdf", ""],
    ["chromium-image-only.pdf", ""],
  ])("reads %s, which the previous library rejected", async (name, text) => {
    await expect(readPdfText(fixture(name))).resolves.toBe(text);
  });

  it("keeps one line per page", async () => {
    await expect(
      readPdfText(textPdf([["Page one"], ["Page two"]])),
    ).resolves.toBe("Page one\nPage two");
  });

  it(`reads at most ${MAX_PDF_TEXT_PAGES} pages`, async () => {
    const pages = Array.from({ length: MAX_PDF_TEXT_PAGES + 5 }, (_, i) => [
      `Page ${i + 1}`,
    ]);
    const text = await readPdfText(textPdf(pages));
    expect(text.split("\n")).toHaveLength(MAX_PDF_TEXT_PAGES);
    expect(text).not.toContain(`Page ${MAX_PDF_TEXT_PAGES + 1}`);
  });

  it("stops once it has more text than the LLM reads", async () => {
    // About 4 000 characters per page: the limit is passed on page 2.
    const filler = Array.from({ length: 50 }, () => "x".repeat(80));
    const pages = Array.from({ length: MAX_PDF_TEXT_PAGES }, (_, i) => [
      `Page ${i + 1}`,
      ...filler,
    ]);
    const text = await readPdfText(textPdf(pages));
    expect(text.length).toBeGreaterThanOrEqual(MAX_LLM_INPUT_CHARS);
    expect(text).toContain("Page 2");
    expect(text).not.toContain("Page 3");
  });

  it("does not modify the buffer it is given", async () => {
    const buffer = fixture("chromium-cv.pdf");
    const copy = Buffer.from(buffer);
    await readPdfText(buffer);
    expect(buffer.equals(copy)).toBe(true);
  });

  it.each([
    ["a file that is not a PDF", Buffer.from("just some text, not a PDF")],
    ["an empty file", Buffer.alloc(0)],
  ])("throws for %s", async (_, buffer) => {
    // pdf.js errors come from Node's own module loader, outside Jest's realm,
    // so they are not `instanceof Error` here: match on their name instead.
    await expect(readPdfText(buffer)).rejects.toMatchObject({
      name: "InvalidPDFException",
    });
  });

  // Without these, pdf.js drops a scanner's JBIG2 or JPEG 2000 image and the
  // page renders blank for OCR.
  it.each([
    ["wasm", "jbig2.wasm"],
    ["wasm", "openjpeg.wasm"],
    ["standard_fonts", "LiberationSans-Regular.ttf"],
    ["cmaps", "UniJIS-UTF16-H.bcmap"],
    ["iccs", "CGATS001Compat-v2-micro.icc"],
  ])("finds pdf.js's %s/%s", (folder, file) => {
    const url = pdfJsFolder(folder);
    expect(url.endsWith("/")).toBe(true);
    expect(existsSync(url + file)).toBe(true);
  });
});

describe("readPdf", () => {
  it("gives the text with the number of pages", async () => {
    await expect(
      readPdf(textPdf([["Page one"], ["Page two"]])),
    ).resolves.toEqual({ text: "Page one\nPage two", pages: 2 });
  });

  it("reads nothing of a PDF over maxPages, but counts its pages", async () => {
    const pages = Array.from({ length: 4 }, (_, i) => [`Page ${i + 1}`]);
    await expect(readPdf(textPdf(pages), 8000, 3)).resolves.toEqual({
      text: "",
      pages: 4,
    });
  });

  it("reads no page once its signal is aborted", async () => {
    const abort = new AbortController();
    abort.abort();
    await expect(
      readPdf(textPdf([["Page one"]]), 8000, 20, abort.signal),
    ).resolves.toEqual({ text: "", pages: 1 });
  });

  it("reads on past 8 000 characters when maxChars allows it", async () => {
    const filler = Array.from({ length: 50 }, () => "x".repeat(80));
    const pages = Array.from({ length: 4 }, (_, i) => [
      `Page ${i + 1}`,
      ...filler,
    ]);
    const { text } = await readPdf(textPdf(pages), 40_000);
    expect(text).toContain("Page 4");
  });
});
