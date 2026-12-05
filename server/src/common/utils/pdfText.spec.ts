import { readFileSync } from "fs";
import { join } from "path";

import { MAX_LLM_INPUT_CHARS } from "./groqExtraction";
import { MAX_PDF_TEXT_PAGES, readPdfText } from "./pdfText";

/** Real PDFs printed by Chromium (Playwright `page.pdf()`), see the README. */
const fixture = (name: string) =>
  readFileSync(join(__dirname, "../../../test/fixtures/pdf", name));

/** Builds a valid PDF from text lines, one array of lines per page. */
function textPdf(pages: string[][]): Buffer {
  const objects: string[] = [];
  const pageIds = pages.map((_, i) => 4 + i * 2);
  objects[1] = "<< /Type /Catalog /Pages 2 0 R >>";
  objects[2] = `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(" ")}] /Count ${pages.length} >>`;
  objects[3] = "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>";
  pages.forEach((lines, i) => {
    // Small font: pdf.js drops text drawn outside the page.
    const shown = lines.map((line) => `(${line}) Tj T*`).join(" ");
    const stream = `BT /F1 6 Tf 7 TL 36 756 Td ${shown} ET`;
    objects[pageIds[i]] =
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents ${pageIds[i] + 1} 0 R >>`;
    objects[pageIds[i] + 1] =
      `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`;
  });
  let body = "%PDF-1.4\n";
  const offsets: number[] = [];
  for (let id = 1; id < objects.length; id++) {
    offsets[id] = body.length;
    body += `${id} 0 obj\n${objects[id]}\nendobj\n`;
  }
  const xref = body.length;
  body += `xref\n0 ${objects.length}\n0000000000 65535 f \n`;
  for (let id = 1; id < objects.length; id++) {
    body += `${String(offsets[id]).padStart(10, "0")} 00000 n \n`;
  }
  body += `trailer\n<< /Size ${objects.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(body, "latin1");
}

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
});
