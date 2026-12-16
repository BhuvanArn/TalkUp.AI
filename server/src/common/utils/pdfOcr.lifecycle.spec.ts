import { existsSync, rmSync } from "fs";
import { join } from "path";

import { textPdf } from "../../test/utils/text-pdf";

/**
 * A fake tesseract.js: the real one runs in pdfOcr.spec.ts. This one makes
 * every wait controllable, to drive the timeout to each point of an OCR and
 * count the workers alive at once.
 */
interface FakeWorker {
  recognize: jest.Mock;
  terminate: jest.Mock;
}
const alive = new Set<FakeWorker>();
let peak = 0;
let startDelayMs = 0;
let recognize: () => Promise<unknown>;
const mockCreateWorker = jest.fn(
  async (_langs: string[], _oem: number, options: { langPath: string }) => {
    await new Promise((resolve) => setTimeout(resolve, startDelayMs));
    const worker: FakeWorker = {
      recognize: jest.fn(() => recognize()),
      terminate: jest.fn(async () => {
        alive.delete(worker);
      }),
    };
    alive.add(worker);
    peak = Math.max(peak, alive.size);
    void options;
    return worker;
  },
);
jest.mock("tesseract.js", () => ({
  OEM: { LSTM_ONLY: 1 },
  createWorker: (...args: Parameters<typeof mockCreateWorker>) =>
    mockCreateWorker(...args),
}));

import { MAX_CONCURRENT_OCR, ocrImage, ocrPdf } from "./pdfOcr";

const line = (text: string, confidence: number) => ({ text, confidence });
const result = (...lines: ReturnType<typeof line>[]) => ({
  data: { blocks: [{ paragraphs: [{ lines }] }] },
});
const reads =
  (text: string, delayMs = 0) =>
  () =>
    new Promise((resolve) =>
      setTimeout(() => resolve(result(line(text, 90))), delayMs),
    );
const hangs = () => new Promise(() => undefined);
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const pdf = textPdf([["Hello"]], 24);

/** Every test ends with no worker left running. */
const expectNoWorkerLeft = () => expect(alive.size).toBe(0);

describe("ocrPdf lifecycle", () => {
  beforeEach(() => {
    peak = 0;
    startDelayMs = 0;
    recognize = reads("Hello");
    mockCreateWorker.mockClear();
  });

  it("keeps lines Tesseract is unsure of out of the text", async () => {
    recognize = async () =>
      result(line("Backend engineer", 92), line("~ ;: ee a", 31));
    await expect(ocrPdf(pdf)).resolves.toBe("Backend engineer");
    expectNoWorkerLeft();
  });

  it("starts tesseract.js with an error handler and local models only", async () => {
    await ocrPdf(pdf);
    const [langs, , options] = mockCreateWorker.mock.calls[0];
    expect(langs).toEqual(["fra", "eng"]);
    expect(options).toMatchObject({
      cacheMethod: "none",
      errorHandler: expect.any(Function),
    });
    expect(existsSync(join(options.langPath, "fra.traineddata.gz"))).toBe(true);
    expect(existsSync(join(options.langPath, "eng.traineddata.gz"))).toBe(true);
    expectNoWorkerLeft();
  });

  it("rejects at the timeout during recognition, then frees its slot", async () => {
    recognize = hangs;
    await expect(ocrPdf(pdf, 200)).rejects.toThrow(
      "OCR timed out after 200 ms",
    );
    recognize = reads("Hello");
    await expect(ocrPdf(pdf)).resolves.toBe("Hello");
    expectNoWorkerLeft();
  });

  it(`never runs more than ${MAX_CONCURRENT_OCR} workers at once`, async () => {
    recognize = reads("Hello", 30);
    const texts = await Promise.all(
      Array.from({ length: MAX_CONCURRENT_OCR * 2 + 1 }, () => ocrPdf(pdf)),
    );
    expect(texts.every((text) => text === "Hello")).toBe(true);
    expect(peak).toBe(MAX_CONCURRENT_OCR);
    expectNoWorkerLeft();
  });

  it("rejects while queued without taking a slot it never got", async () => {
    recognize = hangs;
    const running = Array.from({ length: MAX_CONCURRENT_OCR }, () =>
      ocrPdf(pdf, 400),
    );
    await expect(ocrPdf(pdf, 50)).rejects.toThrow("OCR timed out after 50 ms");
    // The running ones were not disturbed, and time out on their own.
    expect(alive.size).toBe(MAX_CONCURRENT_OCR);
    for (const ocr of running) await expect(ocr).rejects.toThrow("400 ms");
    recognize = reads("Hello");
    await expect(ocrPdf(pdf)).resolves.toBe("Hello");
    expect(peak).toBe(MAX_CONCURRENT_OCR);
    expectNoWorkerLeft();
  });

  it("ends a worker that finishes starting after the time is up", async () => {
    startDelayMs = 150;
    await expect(ocrPdf(pdf, 20)).rejects.toThrow("OCR timed out after 20 ms");
    await sleep(250);
    // Started late, then ended.
    expect(mockCreateWorker).toHaveBeenCalledTimes(1);
    expectNoWorkerLeft();
  });

  it("copies the models again when their folder is gone", async () => {
    await ocrPdf(pdf);
    const first = mockCreateWorker.mock.calls[0][2].langPath;
    rmSync(first, { recursive: true, force: true });

    await expect(ocrPdf(pdf)).resolves.toBe("Hello");
    const second = mockCreateWorker.mock.calls[1][2].langPath;
    expect(second).not.toBe(first);
    expect(existsSync(join(second, "fra.traineddata.gz"))).toBe(true);
    expectNoWorkerLeft();
  });
});

describe("ocrImage", () => {
  beforeEach(() => {
    recognize = reads("Hello");
    mockCreateWorker.mockClear();
  });

  it("reads the lines of an image Tesseract is sure of", async () => {
    recognize = async () =>
      result(line("Backend Software Engineer", 93), line("~~ ;", 20));
    await expect(ocrImage(Buffer.from("jpeg"))).resolves.toBe(
      "Backend Software Engineer",
    );
    expectNoWorkerLeft();
  });

  it("rejects at the timeout, and leaves no worker", async () => {
    recognize = hangs;
    await expect(ocrImage(Buffer.from("jpeg"), 50)).rejects.toThrow(
      "OCR timed out after 50 ms",
    );
    await sleep(20);
    expectNoWorkerLeft();
  });
});
