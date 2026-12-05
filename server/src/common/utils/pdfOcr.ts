import { createCanvas } from "@napi-rs/canvas";
import { copyFile, mkdtemp } from "fs/promises";
import { tmpdir } from "os";
import { dirname, join } from "path";
import { OEM, Worker, createWorker } from "tesseract.js";

import { MAX_LLM_INPUT_CHARS } from "./groqExtraction";
import { openPdf } from "./pdfText";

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

let tessdata: Promise<string> | undefined;

/**
 * Tesseract.js reads every model from one folder, but each model comes in its
 * own npm package: copy them side by side, once per process, into a fresh
 * private folder (a fixed name could be planted or cleaned by someone else).
 */
function tessdataDir(): Promise<string> {
  tessdata ??= (async () => {
    const dir = await mkdtemp(join(tmpdir(), "talkup-tessdata-"));
    for (const lang of LANGUAGES) {
      const pkg = dirname(
        require.resolve(`@tesseract.js-data/${lang}/package.json`),
      );
      const file = `${lang}.traineddata.gz`;
      // best_int: the LSTM model alone, which is all LSTM_ONLY loads.
      await copyFile(join(pkg, "4.0.0_best_int", file), join(dir, file));
    }
    return dir;
  })().catch((error: unknown) => {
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

async function recognizePages(
  buffer: Buffer,
  worker: Worker,
  stopped: () => boolean,
): Promise<string> {
  const task = openPdf(buffer);
  try {
    const doc = await task.promise;
    const pages = Math.min(doc.numPages, MAX_OCR_PAGES);
    let text = "";
    for (
      let n = 1;
      n <= pages && !stopped() && text.length < MAX_LLM_INPUT_CHARS;
      n++
    ) {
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
      const { data } = await worker.recognize(
        await canvas.encode("png"),
        {},
        { text: false, blocks: true },
      );
      for (const block of data.blocks ?? []) {
        for (const paragraph of block.paragraphs) {
          for (const line of paragraph.lines) {
            if (line.confidence >= MIN_LINE_CONFIDENCE) {
              text += line.text.trim() + "\n";
            }
          }
        }
      }
    }
    return text.trim();
  } finally {
    await task.destroy();
  }
}

/**
 * Reads the text of a PDF by OCR, for a scan or a photo with no text layer.
 * Runs locally (Tesseract, French and English): the pages never leave the
 * server. Reads at most {@link MAX_OCR_PAGES} pages and rejects after
 * {@link OCR_TIMEOUT_MS}. Lines Tesseract is unsure of are left out, so a
 * page it cannot read gives a short or empty text.
 */
export async function ocrPdf(
  buffer: Buffer,
  timeoutMs = OCR_TIMEOUT_MS,
): Promise<string> {
  let stopped = false;
  let worker: Worker | undefined;
  let timer: NodeJS.Timeout | undefined;
  const slot = acquireSlot();

  const work = slot.then(async () => {
    const langPath = await tessdataDir();
    if (stopped) throw new Error("OCR stopped");
    const created = await createWorker(LANGUAGES, OEM.LSTM_ONLY, {
      langPath,
      cacheMethod: "none",
      gzip: true,
    }).catch((error: unknown) => {
      // The models may be gone (a tmp cleaner): copy them again next time.
      tessdata = undefined;
      throw error;
    });
    if (stopped) {
      // Timed out while the worker started: nobody else will end it.
      await created.terminate();
      throw new Error("OCR stopped");
    }
    worker = created;
    return recognizePages(buffer, created, () => stopped);
  });
  // After a timeout the work is abandoned: keep its rejection from going
  // unhandled (a terminated worker's pending job never settles anyway).
  work.catch(() => undefined);

  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () => reject(new Error(`OCR timed out after ${timeoutMs} ms`)),
      timeoutMs,
    );
  });

  try {
    return await Promise.race([work, timeout]);
  } finally {
    stopped = true;
    clearTimeout(timer);
    await worker?.terminate();
    // Released here, not by the work: a terminated worker never settles.
    void slot.then((release) => release());
  }
}
