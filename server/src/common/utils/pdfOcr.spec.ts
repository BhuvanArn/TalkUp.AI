import { readFileSync } from "fs";
import { join } from "path";

import { MAX_CONCURRENT_OCR, MAX_OCR_PAGES, ocrPdf } from "./pdfOcr";
import { textPdf } from "../../test/utils/text-pdf";

/** Image-only PDFs printed by Chromium, see the README. */
const fixture = (name: string) =>
  readFileSync(join(__dirname, "../../../test/fixtures/pdf", name));

// Real Tesseract runs: about a second per page, far slower on a busy CI
// runner. Give each OCR its own budget, so a slow runner fails on the Jest
// timeout and not, misleadingly, on an empty text after the 20 s default.
const BUDGET_MS = 90_000;
jest.setTimeout(120_000);

describe("ocrPdf", () => {
  it("reads a French scan, accents included", async () => {
    const text = await ocrPdf(fixture("scan-fr-cv.pdf"), BUDGET_MS);
    expect(text).toContain("Martin-Lefèvre");
    expect(text).toContain("Développeuse back-end");
    expect(text).toContain("Ingénieure logicielle, Société Générale");
    expect(text).toContain("Université Claude Bernard Lyon 1");
  });

  it("reads an English scan laid out in two columns", async () => {
    const text = await ocrPdf(fixture("scan-en-cv-two-columns.pdf"), BUDGET_MS);
    expect(text).toContain("Samuel Okafor");
    expect(text).toContain("Site Reliability Engineer");
    // The white-on-blue sidebar is read too.
    expect(text).toContain("Terraform");
  });

  it("gives an empty text for a page with nothing to read", async () => {
    await expect(
      ocrPdf(fixture("chromium-image-only.pdf"), BUDGET_MS),
    ).resolves.toBe("");
  });

  it(`reads at most ${MAX_OCR_PAGES} pages`, async () => {
    const pages = Array.from({ length: MAX_OCR_PAGES + 2 }, (_, i) => [
      `Page number ${i + 1}`,
    ]);
    const text = await ocrPdf(textPdf(pages, 24), BUDGET_MS);
    expect(text).toContain(`Page number ${MAX_OCR_PAGES}`);
    expect(text).not.toContain(`Page number ${MAX_OCR_PAGES + 1}`);
  });

  it("does not modify the buffer it is given", async () => {
    const buffer = textPdf([["Hello"]], 24);
    const copy = Buffer.from(buffer);
    await ocrPdf(buffer, BUDGET_MS);
    expect(buffer.equals(copy)).toBe(true);
  });

  it("rejects a file that is not a PDF", async () => {
    await expect(
      ocrPdf(Buffer.from("not a PDF"), BUDGET_MS),
    ).rejects.toMatchObject({
      name: "InvalidPDFException",
    });
  });

  it("rejects once the time is up, and frees its slot", async () => {
    await expect(ocrPdf(fixture("scan-fr-cv.pdf"), 1)).rejects.toThrow(
      "OCR timed out after 1 ms",
    );
    // Every slot is free again: more OCRs than slots all complete.
    const texts = await Promise.all(
      Array.from({ length: MAX_CONCURRENT_OCR + 1 }, () =>
        ocrPdf(textPdf([["Queued OCR"]], 24), BUDGET_MS),
      ),
    );
    expect(texts).toEqual(Array(MAX_CONCURRENT_OCR + 1).fill("Queued OCR"));
  });
});
