import { buildWordTimings } from '@/utils/aiSpeechPayload';
import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  TimeoutError,
  fetchAvatarBlob,
  preloadAvatar,
  toFallbackReasonKey,
  withTimeout,
} from './avatar-loader';

describe('buildWordTimings for avatar lip-sync', () => {
  it('produces timings for French responses', () => {
    const { words, wtimes } = buildWordTimings(
      'Bonjour, je suis développeur.',
      2000,
    );
    expect(words.length).toBeGreaterThan(2);
    expect(wtimes[0]).toBe(0);
  });
});

describe('toFallbackReasonKey', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('maps a timeout to its own reason key', async () => {
    vi.useFakeTimers();
    const pending = withTimeout(
      new Promise<never>(() => {}),
      1_000,
      'recruiter.fallback.parseTimeout',
    );
    const rejection = pending.catch((error: unknown) => error);
    await vi.advanceTimersByTimeAsync(1_000);
    const error = await rejection;

    expect(error).toBeInstanceOf(TimeoutError);
    expect(toFallbackReasonKey(error)).toBe('recruiter.fallback.parseTimeout');
    expect(
      toFallbackReasonKey(
        new TimeoutError('recruiter.fallback.downloadTimeout', 1_000),
      ),
    ).toBe('recruiter.fallback.downloadTimeout');
  });

  it('maps any other error to the generic load failure', () => {
    expect(toFallbackReasonKey(new Error('HTTP 404'))).toBe(
      'recruiter.fallback.loadFailed',
    );
    // An error whose message happens to equal a key is not a timeout.
    expect(
      toFallbackReasonKey(new Error('recruiter.fallback.parseTimeout')),
    ).toBe('recruiter.fallback.loadFailed');
    expect(toFallbackReasonKey('boom')).toBe('recruiter.fallback.loadFailed');
  });
});

describe('preloadAvatar', () => {
  const URL_A = '/avatars/a.glb?v=1';

  /** A response whose body is sent by hand. */
  function stubFetch() {
    let body!: ReadableStreamDefaultController<Uint8Array>;
    const fetchMock = vi.fn(
      async (_url: string, _init?: RequestInit) =>
        new Response(
          new ReadableStream<Uint8Array>({
            start(controller) {
              body = controller;
            },
          }),
          { headers: { 'content-length': '4' } },
        ),
    );
    vi.stubGlobal('fetch', fetchMock);
    return {
      fetchMock,
      send: (bytes: number) => body.enqueue(new Uint8Array(bytes)),
      end: () => body.close(),
    };
  }

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('gives the room the download already started, with its progress', async () => {
    const { fetchMock, send, end } = stubFetch();
    const drop = preloadAvatar(URL_A);
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledOnce());
    send(2);
    await new Promise((resolve) => setTimeout(resolve, 0));

    const onProgress = vi.fn();
    const blob = fetchAvatarBlob(URL_A, onProgress);
    expect(onProgress).toHaveBeenLastCalledWith(50);
    send(2);
    end();

    expect((await blob).size).toBe(4);
    expect(onProgress).toHaveBeenLastCalledWith(100);
    expect(fetchMock).toHaveBeenCalledOnce();
    drop();
  });

  it('downloads again when the early download failed', async () => {
    const { fetchMock, send, end } = stubFetch();
    fetchMock.mockRejectedValueOnce(new TypeError('offline'));
    const drop = preloadAvatar(URL_A);

    const blob = fetchAvatarBlob(URL_A);
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    send(4);
    end();

    expect((await blob).size).toBe(4);
    drop();
  });

  it('stops the download of a recruiter left behind', async () => {
    const { fetchMock } = stubFetch();
    const drop = preloadAvatar(URL_A);
    const signal = fetchMock.mock.calls[0][1]?.signal;
    expect(signal?.aborted).toBe(false);

    drop();
    expect(signal?.aborted).toBe(true);

    // Forgotten too: the next room downloads for itself.
    void fetchAvatarBlob(URL_A);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('downloads nothing more when the room is left meanwhile', async () => {
    const fetchMock = vi.fn(
      (_url: string, init?: RequestInit) =>
        new Promise<Response>((_, reject) => {
          init?.signal?.addEventListener('abort', () =>
            reject(new DOMException('left', 'AbortError')),
          );
        }),
    );
    vi.stubGlobal('fetch', fetchMock);
    const drop = preloadAvatar(URL_A);
    const blob = fetchAvatarBlob(URL_A);

    drop();
    await expect(blob).rejects.toThrow('left');
    expect(fetchMock).toHaveBeenCalledOnce();
  });
});
