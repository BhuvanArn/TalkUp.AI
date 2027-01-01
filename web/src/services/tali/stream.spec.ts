import { afterEach, describe, expect, it, vi } from 'vitest';

import { browserTimeZone } from '../../utils/time-zone';
import { refreshSession } from '../axiosInstance';
import { TaliHttpError, parseSseBlock, readSse, streamTali } from './stream';
import type { TaliStreamEvent } from './types';

vi.mock('../axiosInstance', () => ({
  refreshSession: vi.fn().mockResolvedValue(undefined),
}));

const bodyOf = (...chunks: string[]) => {
  const encoder = new TextEncoder();
  return new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(encoder.encode(chunk));
      controller.close();
    },
  });
};

const collect = async (events: AsyncIterable<TaliStreamEvent>) => {
  const out: TaliStreamEvent[] = [];
  for await (const event of events) out.push(event);
  return out;
};

const sse = (status: number, ...chunks: string[]) =>
  new Response(bodyOf(...chunks), {
    status,
    headers: { 'Content-Type': 'text/event-stream' },
  });

describe('parseSseBlock', () => {
  it('reads an event and its JSON data', () => {
    expect(parseSseBlock('event: text.delta\ndata: {"text":"Hi"}')).toEqual({
      type: 'text.delta',
      data: { text: 'Hi' },
    });
  });

  it('reads the receipt of a change Tali made (lot 7)', () => {
    expect(
      parseSseBlock(
        'event: action\ndata: {"callId":"k1","action":{"actionId":"x1","status":"pending"}}',
      ),
    ).toEqual({
      type: 'action',
      data: { callId: 'k1', action: { actionId: 'x1', status: 'pending' } },
    });
  });

  it('ignores comments, unknown events and broken JSON', () => {
    expect(parseSseBlock(': ping')).toBeNull();
    expect(parseSseBlock('event: card.v9\ndata: {}')).toBeNull();
    expect(parseSseBlock('event: text.delta\ndata: {oops')).toBeNull();
    expect(parseSseBlock('event: text.delta')).toBeNull();
  });
});

describe('readSse', () => {
  it('reassembles events split across chunks, and skips pings', async () => {
    const events = await collect(
      readSse(
        bodyOf(
          ': ping\n\nevent: text.del',
          'ta\ndata: {"text":"Ton CV"}\r\n\r\nevent: message.end\ndata: {"status":"complete"}\n\n',
        ),
      ),
    );
    expect(events).toEqual([
      { type: 'text.delta', data: { text: 'Ton CV' } },
      { type: 'message.end', data: { status: 'complete' } },
    ]);
  });

  it('decodes a character split between two chunks', async () => {
    const bytes = new TextEncoder().encode(
      'event: text.delta\ndata: {"text":"é"}\n\n',
    );
    const cut = bytes.indexOf(0xc3) + 1;
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(bytes.slice(0, cut));
        controller.enqueue(bytes.slice(cut));
        controller.close();
      },
    });
    expect(await collect(readSse(body))).toEqual([
      { type: 'text.delta', data: { text: 'é' } },
    ]);
  });

  it('keeps a CRLF split between two chunks as one line end', async () => {
    const events = await collect(
      readSse(
        bodyOf('event: text.delta\r', '\ndata: {"text":"Hi"}\r\n\r', '\n'),
      ),
    );
    expect(events).toEqual([{ type: 'text.delta', data: { text: 'Hi' } }]);
  });
});

describe('streamTali', () => {
  const fetchMock = vi.fn();
  vi.stubGlobal('fetch', fetchMock);

  afterEach(() => {
    fetchMock.mockReset();
    vi.mocked(refreshSession).mockClear();
  });

  const request = () =>
    streamTali({
      conversationId: 'c1',
      action: 'messages',
      body: { message: 'hi' },
      signal: new AbortController().signal,
    });

  it('posts with the session cookie and yields the events', async () => {
    fetchMock.mockResolvedValueOnce(
      sse(200, 'event: text.delta\ndata: {"text":"Hi"}\n\n'),
    );
    expect(await collect(request())).toEqual([
      { type: 'text.delta', data: { text: 'Hi' } },
    ]);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toMatch(/\/v1\/api\/tali\/conversations\/c1\/messages$/);
    expect(init).toMatchObject({
      method: 'POST',
      credentials: 'include',
      body: JSON.stringify({ message: 'hi', timeZone: browserTimeZone() }),
    });
  });

  it("sends the browser's time zone with each message and each regenerate", async () => {
    const zone = vi
      .spyOn(Intl.DateTimeFormat.prototype, 'resolvedOptions')
      .mockReturnValue({
        timeZone: 'America/New_York',
      } as Intl.ResolvedDateTimeFormatOptions);
    fetchMock.mockResolvedValue(
      sse(200, 'event: message.end\ndata: {"status":"complete"}\n\n'),
    );

    await collect(request());
    await collect(
      streamTali({
        conversationId: 'c1',
        action: 'regenerate',
        signal: new AbortController().signal,
      }),
    );
    zone.mockRestore();

    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({
      message: 'hi',
      timeZone: 'America/New_York',
    });
    expect(fetchMock.mock.calls[1][0]).toMatch(/\/c1\/regenerate$/);
    expect(JSON.parse(fetchMock.mock.calls[1][1].body)).toEqual({
      timeZone: 'America/New_York',
    });
  });

  it('sends no time zone when the browser cannot tell', async () => {
    const zone = vi
      .spyOn(Intl.DateTimeFormat.prototype, 'resolvedOptions')
      .mockImplementation(() => {
        throw new RangeError('no time zone');
      });

    expect(browserTimeZone()).toBeUndefined();
    zone.mockRestore();
  });

  it('refreshes the session once on a 401, then tries again', async () => {
    fetchMock
      .mockResolvedValueOnce(new Response(null, { status: 401 }))
      .mockResolvedValueOnce(
        sse(200, 'event: message.end\ndata: {"status":"complete"}\n\n'),
      );
    expect(await collect(request())).toHaveLength(1);
    expect(refreshSession).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('throws the server code of a refusal before the stream', async () => {
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({ statusCode: 409, code: 'tali.busy', message: 'x' }),
        { status: 409 },
      ),
    );
    const error = await collect(request()).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(TaliHttpError);
    expect(error).toMatchObject({ status: 409, code: 'tali.busy' });
  });

  it('has no code for an error without one (validation, 500)', async () => {
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ statusCode: 400, message: ['bad'] }), {
        status: 400,
      }),
    );
    const error = await collect(request()).catch((e: unknown) => e);
    expect(error).toMatchObject({ status: 400, code: undefined });
  });

  it('gives up when the refresh fails, as a refusal', async () => {
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 401 }));
    vi.mocked(refreshSession).mockRejectedValueOnce(new Error('expired'));
    const error = await collect(request()).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(TaliHttpError);
    expect(error).toMatchObject({ status: 401 });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('turns no response at all (offline) into a refusal', async () => {
    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    const error = await collect(request()).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(TaliHttpError);
    expect(error).toMatchObject({ status: 0, code: undefined });
  });

  it('lets an abort through as an abort', async () => {
    fetchMock.mockRejectedValueOnce(new DOMException('stop', 'AbortError'));
    await expect(collect(request())).rejects.toMatchObject({
      name: 'AbortError',
    });
  });
});
