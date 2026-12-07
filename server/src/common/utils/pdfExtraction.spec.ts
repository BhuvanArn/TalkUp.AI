import { BadRequestException, Logger } from "@nestjs/common";

jest.mock("./pdfText", () => ({ readPdfText: jest.fn() }));
jest.mock("./pdfOcr", () => ({ ocrPdf: jest.fn() }));

import { extractPdfText, pdfFileFilter } from "./pdfExtraction";
import { ocrPdf } from "./pdfOcr";
import { readPdfText } from "./pdfText";

const mockReadPdfText = readPdfText as jest.MockedFunction<typeof readPdfText>;
const mockOcrPdf = ocrPdf as jest.MockedFunction<typeof ocrPdf>;

describe("extractPdfText", () => {
  const file = { buffer: Buffer.from("%PDF") };
  const SECRET = "Jane Doe, 12 rue de la Paix, 06 12 34 56 78";
  let logger: { log: jest.Mock; warn: jest.Mock };

  beforeEach(() => {
    mockReadPdfText.mockReset();
    mockOcrPdf.mockReset();
    logger = { log: jest.fn(), warn: jest.fn() };
  });

  const run = (minChars = 10) =>
    extractPdfText(file, logger as unknown as Logger, minChars);

  /** Everything the logger received, to check no text leaks into the logs. */
  const logged = () =>
    [...logger.log.mock.calls, ...logger.warn.mock.calls].flat().join(" ");

  it("returns the text layer when it is long enough, without OCR", async () => {
    mockReadPdfText.mockResolvedValue(SECRET);
    await expect(run()).resolves.toBe(SECRET);
    expect(mockOcrPdf).not.toHaveBeenCalled();
  });

  it("reads the pages by OCR when the text layer is too short", async () => {
    mockReadPdfText.mockResolvedValue("");
    mockOcrPdf.mockResolvedValue(SECRET);
    await expect(run()).resolves.toBe(SECRET);
    expect(mockOcrPdf).toHaveBeenCalledWith(file.buffer);
    // Lengths only: a CV is personal data.
    expect(logged()).toContain(`OCR read ${SECRET.length} chars`);
    expect(logged()).not.toContain("Jane");
  });

  it("keeps the text layer when OCR reads less", async () => {
    mockReadPdfText.mockResolvedValue("Offer");
    mockOcrPdf.mockResolvedValue("");
    await expect(run()).resolves.toBe("Offer");
  });

  it("returns the short text layer when OCR fails, and logs why", async () => {
    mockReadPdfText.mockResolvedValue("Offer");
    mockOcrPdf.mockRejectedValue(new Error("OCR timed out after 20000 ms"));
    await expect(run()).resolves.toBe("Offer");
    expect(logger.warn).toHaveBeenCalledWith(
      expect.stringContaining("OCR timed out"),
    );
    expect(logged()).not.toContain("Offer");
  });

  it("turns a file pdf.js cannot open into a 400, without OCR", async () => {
    mockReadPdfText.mockRejectedValue(new Error("Invalid PDF structure"));
    await expect(run()).rejects.toThrow(
      "The file is not a valid PDF or could not be parsed.",
    );
    expect(mockOcrPdf).not.toHaveBeenCalled();
  });
});

describe("pdfFileFilter", () => {
  const run = (mimetype: string, originalname?: string) => {
    const cb = jest.fn();
    pdfFileFilter({}, { mimetype, originalname }, cb);
    return cb;
  };

  it.each([
    "application/pdf",
    "application/octet-stream",
    "application/x-pdf",
    "",
  ])("accepts the %p mimetype", (mimetype) => {
    expect(run(mimetype, "cv")).toHaveBeenCalledWith(null, true);
  });

  it("accepts any mimetype when the name ends in .pdf", () => {
    expect(run("text/plain", "Offer.PDF")).toHaveBeenCalledWith(null, true);
  });

  it("rejects another file type with a 400", () => {
    const cb = run("image/png", "photo.png");
    expect(cb).toHaveBeenCalledWith(expect.any(BadRequestException), false);
  });
});
