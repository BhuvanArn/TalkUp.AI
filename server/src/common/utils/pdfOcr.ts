import { createCanvas } from "@napi-rs/canvas";
import { access, copyFile, mkdtemp, rm } from "fs/promises";
import { tmpdir } from "os";
import { dirname, join } from "path";
import { OEM, Worker, createWorker } from "tesseract.js";

import { MAX_LLM_INPUT_CHARS } from "./groqExtraction";
import { openPdf } from "./pdfText";
import type { PDFDocumentLoadingTask } from "pdfjs-dist/legacy/build/pdf.mjs";

/** Pages read by OCR at most: a CV or a job offer holds on the first ones. */
export const MAX_OCR_PAGES = 3;

/** Whole OCR budget for one PDF, waiting for a free slot included. */
export const OCR_TIMEOUT_MS = 20_000;

/** OCR runs at most this many at once: each one holds a worker of ~100 MB. */
export const MAX_CONCURRENT_OCR = 2;

/** 2 = 144 DPI: enough for a scan, and higher made noisy photos worse. */
const RENDER_SCALE = 2;

/** Longest side of a rendered page, so an oversized page stays bounded. */
const MAX_RENDER_SIDE_PX = 2500;

/**
 * Lines Tesseract is less sure about than this are dropped: on a photo, the
 * background reads as lines of nonsense, which would pass the "long enough"
 * check and reach the LLM. A clean scan reads at 90+.
 */
const MIN_LINE_CONFIDENCE = 50;

/** French and English models, shipped with the server: nothing is downloaded. */
const LANGUAGES = ["fra", "eng"];

const modelFile = (lang: string) => `${lang}.traineddata.gz`;

let tessdata: Promise<string> | undefined;

/**
 * Tesseract.js reads every model from one folder, but each model comes in its
 * own npm package: copy them side by side into a fresh private folder (a fixed
 * name could be planted by someone else).
 */
async function copyModels(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "talkup-tessdata-"));
  for (const lang of LANGUAGES) {
    const pkg = dirname(
      require.resolve(`@tesseract.js-data/${lang}/package.json`),
    );
    // best_int: the LSTM model alone, which is all LSTM_ONLY loads.
    await copyFile(
      join(pkg, "4.0.0_best_int", modelFile(lang)),
      join(dir, modelFile(lang)),
    );
  }
  return dir;
}

/**
 * The folder of models, copied once per process, and again if a file went
 * missing (a tmp cleaner): tesseract.js does not report a missing model, it
 * throws outside any promise and never finishes starting.
 */
async function tessdataDir(): Promise<string> {
  const current = tessdata;
  if (current) {
    const dir = await current;
    const present = await Promise.all(
      LANGUAGES.map((lang) =>
        access(join(dir, modelFile(lang))).then(
          () => true,
          () => false,
        ),
      ),
    );
    if (present.every(Boolean)) return dir;
    if (tessdata === current) {
      tessdata = undefined;
      await rm(dir, { recursive: true, force: true });
    }
  }
  tessdata ??= copyModels().catch((error: unknown) => {
    tessdata = undefined;
    throw error;
  });
  return tessdata;
}

let activeOcr = 0;
const waitingOcr: Array<() => void> = [];

/** Resolves with a `release` function once fewer than the max OCRs run. */
function acquireSlot(): Promise<() => void> {
  const release = () => {
    const next = waitingOcr.shift();
    if (next) next();
    else activeOcr--;
  };
  if (activeOcr < MAX_CONCURRENT_OCR) {
    activeOcr++;
    return Promise.resolve(release);
  }
  return new Promise((resolve) => waitingOcr.push(() => resolve(release)));
}

/** The lines of one image Tesseract is sure enough of, one per line. */
async function recognizeImage(worker: Worker, image: Buffer): Promise<string> {
  const { data } = await worker.recognize(
    image,
    {},
    { text: false, blocks: true },
  );
  let text = "";
  for (const block of data.blocks ?? []) {
    for (const paragraph of block.paragraphs) {
      for (const line of paragraph.lines) {
        if (line.confidence >= MIN_LINE_CONFIDENCE) {
          text += line.text.trim() + "\n";
        }
      }
    }
  }
  return text;
}

async function recognizePages(
  task: PDFDocumentLoadingTask,
  worker: Worker,
  stopped: () => boolean,
  maxChars: number,
): Promise<string> {
  const doc = await task.promise;
  const pages = Math.min(doc.numPages, MAX_OCR_PAGES);
  let text = "";
  for (let n = 1; n <= pages && text.length < maxChars; n++) {
    const page = await doc.getPage(n);
    const { width, height } = page.getViewport({ scale: 1 });
    const scale = Math.min(
      RENDER_SCALE,
      MAX_RENDER_SIDE_PX / Math.max(width, height),
    );
    const viewport = page.getViewport({ scale });
    const canvas = createCanvas(
      Math.ceil(viewport.width),
      Math.ceil(viewport.height),
    );
    await page.render({
      // pdf.js draws on @napi-rs/canvas in Node, which its DOM types miss.
      canvas: canvas as unknown as HTMLCanvasElement,
      canvasContext: canvas.getContext(
        "2d",
      ) as unknown as CanvasRenderingContext2D,
      viewport,
    }).promise;
    page.cleanup();
    const image = await canvas.encode("png");
    // Checked right before the call: a terminated worker would throw outside
    // any promise.
    if (stopped()) break;
    text += await recognizeImage(worker, image);
  }
  return text.trim();
}

/**
 * Runs one OCR job on a worker of its own, once a slot is free. Rejects after
 * `timeoutMs`, waiting for the slot included; `stopped()` turns true then, and
 * the job must check it right before each call to the worker: a terminated
 * worker throws outside any promise.
 */
async function runOcr<T>(
  timeoutMs: number,
  job: (
    worker: Worker,
    stopped: () => boolean,
    untilStopped: <U>(promise: Promise<U>) => Promise<U>,
  ) => Promise<T>,
): Promise<T> {
  let stopped = false;
  let timeUp!: (error: Error) => void;
  // Every wait below races this, so a timeout settles them all at once:
  // a terminated tesseract.js worker never settles its pending job.
  const stop = new Promise<never>((_, reject) => (timeUp = reject));
  stop.catch(() => undefined);
  const timer = setTimeout(
    () => timeUp(new Error(`OCR timed out after ${timeoutMs} ms`)),
    timeoutMs,
  );
  const untilStopped = <U>(promise: Promise<U>) =>
    Promise.race([promise, stop]);

  const slot = acquireSlot();
  let worker: Worker | undefined;
  try {
    await untilStopped(slot);
    const langPath = await untilStopped(tessdataDir());
    const starting = createWorker(LANGUAGES, OEM.LSTM_ONLY, {
      langPath,
      cacheMethod: "none",
      gzip: true,
      // Without it, a worker error is thrown outside any promise.
      errorHandler: () => undefined,
    });
    // Stopped while it starts: end it once started, as nobody else will.
    starting.then(
      (started) => (stopped ? started.terminate() : undefined),
      () => undefined,
    );
    worker = await untilStopped(starting);
    const started = worker;
    return await untilStopped(job(started, () => stopped, untilStopped));
  } finally {
    stopped = true;
    clearTimeout(timer);
    await worker?.terminate();
    // A worker still starting is ended by the hook above, a moment after
    // this slot is handed on: the cap can be passed by one, briefly.
    void slot.then((release) => release());
  }
}

/**
 * Reads the text of a PDF by OCR, for a scan or a photo with no text layer.
 * Runs locally (Tesseract, French and English): the pages never leave the
 * server. Reads at most {@link MAX_OCR_PAGES} pages, stops once it has
 * `maxChars` characters, and rejects after `timeoutMs` ({@link
 * OCR_TIMEOUT_MS} by default), waiting for a slot included. Lines Tesseract
 * is unsure of are left out, so a page it cannot read gives a short or empty
 * text.
 */
export async function ocrPdf(
  buffer: Buffer,
  timeoutMs = OCR_TIMEOUT_MS,
  maxChars = MAX_LLM_INPUT_CHARS,
): Promise<string> {
  let task: PDFDocumentLoadingTask | undefined;
  try {
    return await runOcr(timeoutMs, (worker, stopped) => {
      task = openPdf(buffer);
      return recognizePages(task, worker, stopped, maxChars);
    });
  } finally {
    await task?.destroy();
  }
}

/**
 * Reads the text of an image (PNG, JPEG) by OCR, locally, with the same slots
 * and limits as {@link ocrPdf}. Never describes the image: only its text.
 */
export async function ocrImage(
  image: Buffer,
  timeoutMs = OCR_TIMEOUT_MS,
): Promise<string> {
  return runOcr(timeoutMs, async (worker, stopped) =>
    stopped() ? "" : (await recognizeImage(worker, image)).trim(),
  );
}
