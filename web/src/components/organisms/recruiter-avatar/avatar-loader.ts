import type { RecruiterFallbackReasonKey } from './types';

/** Avaturn recruiter model is ~14 MB; allow time on slower connections. */
const AVATAR_LOAD_TIMEOUT_MS = 45_000;

/** The 3D panel and its engine, loaded apart from the rest of the app. */
const loadRecruiterAvatar3D = () => import('./recruiter-avatar-3d');

interface AvatarDownload {
  blob: Promise<Blob>;
  progress: number;
  listeners: Set<(pct: number) => void>;
  controller: AbortController;
}

/** Models being downloaded, or kept, for an open simulation page. */
const preloads = new Map<string, AvatarDownload>();

/**
 * Starts downloading a model ahead of the room. The returned function drops it,
 * and stops the download if it is still running.
 */
function preloadAvatar(url: string): () => void {
  const running = preloads.get(url);
  if (running) return () => dropPreload(url, running);

  const controller = new AbortController();
  const listeners: AvatarDownload['listeners'] = new Set();
  const download: AvatarDownload = {
    controller,
    listeners,
    progress: 0,
    blob: downloadAvatar(
      url,
      (pct) => {
        download.progress = pct;
        listeners.forEach((listener) => listener(pct));
      },
      controller.signal,
    ),
  };
  preloads.set(url, download);
  // Failed ahead of time: the room tries again by itself.
  download.blob.catch(() => dropPreload(url, download));
  return () => dropPreload(url, download);
}

function dropPreload(url: string, download: AvatarDownload) {
  download.controller.abort();
  if (preloads.get(url) === download) preloads.delete(url);
}

/** The model, from its early download when there is one. */
async function fetchAvatarBlob(
  url: string,
  onProgress?: (pct: number) => void,
): Promise<Blob> {
  const preload = preloads.get(url);
  if (!preload) return downloadAvatar(url, onProgress);

  onProgress?.(preload.progress);
  if (onProgress) preload.listeners.add(onProgress);
  try {
    return await preload.blob;
  } catch {
    return downloadAvatar(url, onProgress);
  } finally {
    if (onProgress) preload.listeners.delete(onProgress);
  }
}

async function downloadAvatar(
  url: string,
  onProgress?: (pct: number) => void,
  signal?: AbortSignal,
): Promise<Blob> {
  // The URL carries a version: the browser may keep the file.
  const response = await fetch(url, { signal });
  if (!response.ok) {
    throw new Error(`Avatar model HTTP ${response.status} for ${url}`);
  }

  const contentLength = Number(response.headers.get('content-length') ?? 0);
  if (!response.body) {
    const blob = await response.blob();
    onProgress?.(100);
    return blob;
  }

  const reader = response.body.getReader();
  // Typed as BlobPart[] so `new Blob(chunks)` type-checks: a Uint8Array's
  // backing buffer is ArrayBufferLike (possibly SharedArrayBuffer), which the
  // BlobPart[] parameter of Blob accepts but Uint8Array[] does not under lib.dom.
  const chunks: BlobPart[] = [];
  let loaded = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    loaded += value.length;
    if (contentLength > 0) {
      onProgress?.(Math.min(99, Math.round((loaded / contentLength) * 100)));
    }
  }

  onProgress?.(100);
  return new Blob(chunks, { type: 'model/gltf-binary' });
}

/** Rejection of `withTimeout`, carrying the fallback reason to show. */
class TimeoutError extends Error {
  readonly reasonKey: RecruiterFallbackReasonKey;

  constructor(reasonKey: RecruiterFallbackReasonKey, ms: number) {
    super(`Avatar load step timed out after ${ms} ms (${reasonKey})`);
    this.name = 'TimeoutError';
    this.reasonKey = reasonKey;
  }
}

function withTimeout<T>(
  promise: Promise<T>,
  ms: number,
  reasonKey: RecruiterFallbackReasonKey,
) {
  return Promise.race([
    promise,
    new Promise<T>((_, reject) => {
      window.setTimeout(() => reject(new TimeoutError(reasonKey, ms)), ms);
    }),
  ]);
}

/** Fallback reason for a failed 3D load: the timeout's own, else a generic one. */
function toFallbackReasonKey(error: unknown): RecruiterFallbackReasonKey {
  return error instanceof TimeoutError
    ? error.reasonKey
    : 'recruiter.fallback.loadFailed';
}

/** Waits until the container has non-zero layout dimensions. */
function waitForElementSize(
  element: HTMLElement,
  timeoutMs = 5_000,
): Promise<void> {
  if (element.clientWidth > 0 && element.clientHeight > 0) {
    return Promise.resolve();
  }

  return new Promise((resolve, reject) => {
    const observer = new ResizeObserver(() => {
      if (element.clientWidth > 0 && element.clientHeight > 0) {
        observer.disconnect();
        resolve();
      }
    });
    observer.observe(element);

    window.setTimeout(() => {
      observer.disconnect();
      if (element.clientWidth > 0 && element.clientHeight > 0) {
        resolve();
      } else {
        reject(new Error('Avatar container has no dimensions'));
      }
    }, timeoutMs);
  });
}

export {
  AVATAR_LOAD_TIMEOUT_MS,
  TimeoutError,
  fetchAvatarBlob,
  loadRecruiterAvatar3D,
  preloadAvatar,
  toFallbackReasonKey,
  waitForElementSize,
  withTimeout,
};
