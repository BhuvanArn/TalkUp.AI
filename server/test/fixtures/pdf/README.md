# PDF fixtures

Real PDFs printed by Chromium with Playwright (`page.setContent(html)` then `page.pdf()`), used by `src/common/utils/pdfText.spec.ts` and `pdfOcr.spec.ts`.

| File | HTML | Text layer |
|---|---|---|
| `chromium-cv.pdf` | `<h1>Jane Doe</h1><p>Backend engineer, five years of Go and TypeScript. Paris.</p>` | yes |
| `chromium-one-word.pdf` | `<p>Offer</p>` | yes |
| `chromium-blank-page.pdf` | empty page | no |
| `chromium-image-only.pdf` | one SVG rectangle, standing for a scan | no |

`pdf-parse-debugging-disabled` 1.1.1 rejected the last three with "bad XRef entry" (#219).

## Scans

Image-only PDFs, standing for a scanned CV: an HTML CV is screenshotted by Chromium, scaled down to 100 DPI, and the PNG is printed as a full A4 page. They have no text layer, so only OCR reads them. The CVs are made up.

| File | Content |
|---|---|
| `scan-fr-cv.pdf` | French CV, one column, accents (Élodie Martin-Lefèvre) |
| `scan-en-cv-two-columns.pdf` | English CV, white-on-blue sidebar and a main column (Samuel Okafor) |
