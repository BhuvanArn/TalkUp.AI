import { createCanvas, loadImage } from "@napi-rs/canvas";

const mockReadPdf = jest.fn();
const mockOcrPdf = jest.fn();
const mockOcrImage = jest.fn();
jest.mock("@common/utils/pdfText", () => ({
  readPdf: (...args: unknown[]) => mockReadPdf(...args),
}));
jest.mock("@common/utils/pdfOcr", () => ({
  MAX_OCR_PAGES: 3,
  ocrPdf: (...args: unknown[]) => mockOcrPdf(...args),
  ocrImage: (...args: unknown[]) => mockOcrImage(...args),
}));

import {
  TaliAttachmentKind,
  TaliAttachmentReadBy,
} from "@entities/taliAttachment.entity";

import { TALI_ATTACHMENT_MAX_CHARS } from "../tali.config";
import {
  readTaliFile,
  reencodeImage,
  TALI_FILE_ERROR,
  TaliFileError,
} from "./tali-attachment-reader";

const PDF = Buffer.from("%PDF-1.7\n…");

const png = (width: number, height: number): Buffer => {
  const canvas = createCanvas(width, height);
  const context = canvas.getContext("2d");
  context.fillStyle = "#336699";
  context.fillRect(0, 0, width, height);
  return canvas.toBuffer("image/png");
};

const codeOf = async (promise: Promise<unknown>): Promise<string> => {
  try {
    await promise;
  } catch (error) {
    if (error instanceof TaliFileError) return error.code;
    throw error;
  }
  throw new Error("expected a TaliFileError");
};

const noVision = jest.fn().mockResolvedValue(null);

describe("readTaliFile", () => {
  beforeEach(() => {
    mockReadPdf.mockReset();
    mockOcrPdf.mockReset();
    mockOcrImage.mockReset();
    noVision.mockClear();
  });

  it("refuses a file whose bytes are not a supported type, whatever its name", async () => {
    await expect(
      codeOf(readTaliFile(Buffer.from("PK\u0003\u0004word"), noVision)),
    ).resolves.toBe(TALI_FILE_ERROR.TYPE_UNSUPPORTED);
  });

  describe("PDF", () => {
    it("reads the text layer, with its pages", async () => {
      mockReadPdf.mockResolvedValue({ text: "x".repeat(200), pages: 4 });

      await expect(readTaliFile(PDF, noVision)).resolves.toEqual({
        kind: TaliAttachmentKind.PDF,
        pages: 4,
        pagesRead: null,
        readBy: TaliAttachmentReadBy.TEXT,
        truncated: false,
        text: "x".repeat(200),
      });
      expect(mockReadPdf).toHaveBeenCalledWith(
        PDF,
        40_000,
        20,
        expect.any(AbortSignal),
      );
      expect(mockOcrPdf).not.toHaveBeenCalled();
    });

    it("cuts the text at 40 000 characters, and says so", async () => {
      mockReadPdf.mockResolvedValue({
        text: "y".repeat(TALI_ATTACHMENT_MAX_CHARS + 500),
        pages: 20,
      });
      const read = await readTaliFile(PDF, noVision);
      expect(read.text).toHaveLength(TALI_ATTACHMENT_MAX_CHARS);
      expect(read.truncated).toBe(true);
    });

    it("refuses over 20 pages", async () => {
      mockReadPdf.mockResolvedValue({ text: "", pages: 34 });
      await expect(codeOf(readTaliFile(PDF, noVision))).resolves.toBe(
        TALI_FILE_ERROR.TOO_MANY_PAGES,
      );
    });

    it("calls a PDF pdf.js cannot open unreadable", async () => {
      mockReadPdf.mockRejectedValue(new Error("Invalid PDF structure"));
      await expect(codeOf(readTaliFile(PDF, noVision))).resolves.toBe(
        TALI_FILE_ERROR.UNREADABLE,
      );
    });

    it("reads a long scan by OCR, and says which pages were read", async () => {
      mockReadPdf.mockResolvedValue({ text: "", pages: 7 });
      mockOcrPdf.mockResolvedValue("Retours de l'entretien RH");

      await expect(readTaliFile(PDF, noVision)).resolves.toMatchObject({
        pages: 7,
        pagesRead: 3,
        readBy: TaliAttachmentReadBy.OCR,
        text: "Retours de l'entretien RH",
      });
      expect(mockOcrPdf.mock.calls[0][2]).toBe(TALI_ATTACHMENT_MAX_CHARS);
    });

    it("does not say pages are missing when a scan has 3 or fewer", async () => {
      mockReadPdf.mockResolvedValue({ text: "", pages: 2 });
      mockOcrPdf.mockResolvedValue("Two pages read");
      await expect(readTaliFile(PDF, noVision)).resolves.toMatchObject({
        pagesRead: null,
        readBy: TaliAttachmentReadBy.OCR,
      });
    });

    it("keeps a short text layer when the OCR fails", async () => {
      mockReadPdf.mockResolvedValue({ text: "Offer", pages: 1 });
      mockOcrPdf.mockRejectedValue(new Error("OCR timed out"));
      await expect(readTaliFile(PDF, noVision)).resolves.toMatchObject({
        readBy: TaliAttachmentReadBy.TEXT,
        text: "Offer",
      });
    });

    it("calls a PDF with nothing to read unreadable", async () => {
      mockReadPdf.mockResolvedValue({ text: "", pages: 1 });
      mockOcrPdf.mockResolvedValue("  ");
      await expect(codeOf(readTaliFile(PDF, noVision))).resolves.toBe(
        TALI_FILE_ERROR.UNREADABLE,
      );
    });

    it("gives up after its time, as unreadable", async () => {
      mockReadPdf.mockReturnValue(new Promise(() => undefined));
      await expect(codeOf(readTaliFile(PDF, noVision, 20))).resolves.toBe(
        TALI_FILE_ERROR.UNREADABLE,
      );
      // The text layer is told to stop reading pages.
      const signal = mockReadPdf.mock.calls[0][3] as AbortSignal;
      expect(signal.aborted).toBe(true);
    });
  });

  describe("image", () => {
    it("is described by the vision model, as a re-encoded JPEG", async () => {
      const describe = jest
        .fn()
        .mockResolvedValue("A LinkedIn job post: Backend Engineer, Qonto.");

      await expect(readTaliFile(png(40, 20), describe)).resolves.toEqual({
        kind: TaliAttachmentKind.IMAGE,
        pages: null,
        pagesRead: null,
        readBy: TaliAttachmentReadBy.VISION,
        truncated: false,
        text: "A LinkedIn job post: Backend Engineer, Qonto.",
      });
      const jpeg: Buffer = describe.mock.calls[0][0];
      expect([...jpeg.subarray(0, 3)]).toEqual([0xff, 0xd8, 0xff]);
      expect(mockOcrImage).not.toHaveBeenCalled();
    });

    it("decodes two images at a time, the others waiting their turn", async () => {
      const describe = jest.fn().mockResolvedValue("A chart");
      const reads = await Promise.all(
        [1, 2, 3, 4].map(() => readTaliFile(png(40, 30), describe)),
      );
      expect(reads.map((r) => r.readBy)).toEqual(
        Array(4).fill(TaliAttachmentReadBy.VISION),
      );
      // The slots were all given back: a fifth image decodes at once.
      await expect(readTaliFile(png(8, 8), describe)).resolves.toMatchObject({
        text: "A chart",
      });
    });

    it("is read by OCR when the vision model gives nothing", async () => {
      mockOcrImage.mockResolvedValue("Backend Software Engineer (Go)");
      await expect(readTaliFile(png(10, 10), noVision)).resolves.toMatchObject({
        readBy: TaliAttachmentReadBy.OCR,
        text: "Backend Software Engineer (Go)",
      });
    });

    it("is read by OCR when the vision model throws", async () => {
      mockOcrImage.mockResolvedValue("Some text");
      const failing = jest.fn().mockRejectedValue(new Error("boom"));
      await expect(readTaliFile(png(10, 10), failing)).resolves.toMatchObject({
        readBy: TaliAttachmentReadBy.OCR,
      });
    });

    it("is image.unreadable when neither reads it", async () => {
      mockOcrImage.mockRejectedValue(new Error("OCR timed out"));
      await expect(codeOf(readTaliFile(png(10, 10), noVision))).resolves.toBe(
        TALI_FILE_ERROR.IMAGE_UNREADABLE,
      );
    });

    it("refuses an image over 50 million pixels from its header, before decoding it", async () => {
      const huge = png(4, 4);
      huge.writeUInt32BE(10_000, 16);
      huge.writeUInt32BE(5_001, 20);
      await expect(codeOf(readTaliFile(huge, noVision))).resolves.toBe(
        TALI_FILE_ERROR.IMAGE_TOO_LARGE,
      );
      expect(noVision).not.toHaveBeenCalled();
    });

    it("is unreadable when its header declares no pixels", async () => {
      const empty = png(4, 4);
      empty.writeUInt32BE(0, 16);
      await expect(codeOf(readTaliFile(empty, noVision))).resolves.toBe(
        TALI_FILE_ERROR.UNREADABLE,
      );
    });

    it("is unreadable when its bytes do not decode", async () => {
      const broken = Buffer.concat([
        Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
        Buffer.from("not really a png"),
      ]);
      await expect(codeOf(readTaliFile(broken, noVision))).resolves.toBe(
        TALI_FILE_ERROR.UNREADABLE,
      );
    });
  });
});

describe("reencodeImage", () => {
  it("keeps a small image's size", async () => {
    const image = await loadImage(await reencodeImage(png(300, 200)));
    expect([image.width, image.height]).toEqual([300, 200]);
  });

  it("brings the long side down to 2 000 px", async () => {
    const image = await loadImage(await reencodeImage(png(4000, 1000)));
    expect([image.width, image.height]).toEqual([2000, 500]);
  });
});
