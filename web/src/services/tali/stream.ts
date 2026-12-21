import { API_BASE_URL } from '../../config/env';
import { API_ROUTES } from '../api';
import { refreshSession } from '../axiosInstance';
import type { TaliErrorCode, TaliPostMessage, TaliStreamEvent } from './types';

/**
 * Tali's answer stream (docs/architecture/tali-agent.md §6.2, §12): a `POST`
 * answered in server-sent events. `EventSource` only does `GET`, and axios
 * cannot read a body as it arrives in the browser, so this reads it with
 * `fetch` and a `ReadableStream`. Stop is the caller's `AbortController`.
 */

/** An error answered before the stream started, as a normal HTTP response. */
export class TaliHttpError extends Error {
  constructor(
    public readonly status: number,
    /** The server's code, absent for a validation error (400) or a 401. */
    public readonly code?: TaliErrorCode,
  ) {
    super(`Tali request failed with ${status}${code ? ` (${code})` : ''}`);
    this.name = 'TaliHttpError';
  }
}

const EVENT_TYPES = new Set<TaliStreamEvent['type']>([
  'message.start',
  'context.skipped',
  'tool.start',
  'tool.end',
  'action',
  'text.delta',
  'message.end',
  'error',
]);

/**
 * Parses one SSE block (the lines between two blank lines). Comments (`: ping`)
 * and unknown or malformed events give `null`: a newer server must not break
 * an older page.
 */
export const parseSseBlock = (block: string): TaliStreamEvent | null => {
  let type = 'message';
  const data: string[] = [];
  for (const line of block.split('\n')) {
    if (!line || line.startsWith(':')) continue;
    const colon = line.indexOf(':');
    const field = colon === -1 ? line : line.slice(0, colon);
    let value = colon === -1 ? '' : line.slice(colon + 1);
    if (value.startsWith(' ')) value = value.slice(1);
    if (field === 'event') type = value;
    else if (field === 'data') data.push(value);
  }
  if (!EVENT_TYPES.has(type as TaliStreamEvent['type']) || !data.length) {
    return null;
  }
  try {
    return {
      type,
      data: JSON.parse(data.join('\n')),
    } as TaliStreamEvent;
  } catch {
    return null;
  }
};

/** Reads a body of server-sent events, one event at a time. */
export async function* readSse(
  body: ReadableStream<Uint8Array>,
): AsyncGenerator<TaliStreamEvent> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  try {
    for (;;) {
      const { value, done } = await reader.read();
      buffer += decoder.decode(value, { stream: !done });
      // The spec allows CRLF and CR line ends as well as LF. A CR at the end of
      // a chunk waits for the next one: with its LF, it is one line end.
      const held = !done && buffer.endsWith('\r') ? '\r' : '';
      if (held) buffer = buffer.slice(0, -1);
      buffer = buffer.replace(/\r\n?/g, '\n');
      let end = buffer.indexOf('\n\n');
      while (end !== -1) {
        const event = parseSseBlock(buffer.slice(0, end));
        buffer = buffer.slice(end + 2);
        if (event) yield event;
        end = buffer.indexOf('\n\n');
      }
      buffer += held;
      if (done) break;
    }
  } finally {
    reader.releaseLock();
  }
}

const readErrorCode = async (
  response: Response,
): Promise<TaliErrorCode | undefined> => {
  try {
    const body = (await response.json()) as { code?: unknown };
    return typeof body.code === 'string' && body.code.startsWith('tali.')
      ? (body.code as TaliErrorCode)
      : undefined;
  } catch {
    return undefined;
  }
};

/**
 * The browser's IANA time zone, sent with each message and each regenerate:
 * Tali writes dates and times in it. Undefined when the browser cannot tell;
 * the server then uses Europe/Paris.
 */
export const browserTimeZone = (): string | undefined => {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || undefined;
  } catch {
    return undefined;
  }
};

export interface TaliStreamRequest {
  conversationId: string;
  /** `messages` sends a question; `regenerate` answers the last one again. */
  action: 'messages' | 'regenerate';
  body?: TaliPostMessage;
  signal: AbortSignal;
}

/**
 * Opens the stream and yields its events. A 401 before the stream refreshes
 * the session through axios's shared refresh, then tries once more. Any other
 * failure before the stream (an HTTP error, no network, a failed refresh)
 * throws a `TaliHttpError`: nothing reached Tali. An abort throws the
 * `AbortError` of `fetch`.
 */
export async function* streamTali({
  conversationId,
  action,
  body,
  signal,
}: TaliStreamRequest): AsyncGenerator<TaliStreamEvent> {
  const url = `${API_BASE_URL}${API_ROUTES.tali}/conversations/${encodeURIComponent(conversationId)}/${action}`;
  const request = () =>
    fetch(url, {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'text/event-stream',
      },
      body: JSON.stringify({ ...body, timeZone: browserTimeZone() }),
      signal,
    });
  // No response at all (offline, DNS): the question never reached the server.
  const send = async () => {
    try {
      return await request();
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') {
        throw error;
      }
      throw new TaliHttpError(0);
    }
  };

  let response = await send();
  if (response.status === 401) {
    try {
      await refreshSession();
    } catch {
      throw new TaliHttpError(401);
    }
    response = await send();
  }
  if (!response.ok || !response.body) {
    throw new TaliHttpError(response.status, await readErrorCode(response));
  }
  yield* readSse(response.body);
}
