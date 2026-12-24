import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useSimulationWebSocket } from './useSimulationWebSocket';

/**
 * With the real `react-use-websocket`: `reconnect` relies on when the library
 * opens a socket, which a mock of it cannot prove.
 */
class FakeSocket {
  static readonly CONNECTING = 0;
  static readonly OPEN = 1;
  static readonly CLOSING = 2;
  static readonly CLOSED = 3;
  static all: FakeSocket[] = [];
  static get live() {
    return FakeSocket.all.filter((one) => one.readyState <= FakeSocket.OPEN);
  }

  readyState = FakeSocket.CONNECTING;
  onopen: ((event: Event) => void) | null = null;
  onclose: ((event: CloseEvent) => void) | null = null;
  onmessage: ((event: MessageEvent) => void) | null = null;
  onerror: ((event: Event) => void) | null = null;

  constructor(readonly url: string) {
    FakeSocket.all.push(this);
  }

  open() {
    this.readyState = FakeSocket.OPEN;
    this.onopen?.(new Event('open'));
  }

  /** Ends the connection as the network, the server or the page would. */
  close(code = 1000) {
    if (this.readyState === FakeSocket.CLOSED) return;
    this.readyState = FakeSocket.CLOSED;
    this.onclose?.(new CloseEvent('close', { code }));
  }

  send() {}
}

const URL = 'ws://example.com/ws';
const last = () => FakeSocket.all[FakeSocket.all.length - 1];
// Asynchronous: the library awaits the URL before it opens a socket.
const run = (step: () => void) =>
  act(async () => {
    step();
    await vi.advanceTimersByTimeAsync(0);
  });
const wait = (ms: number) =>
  act(async () => void (await vi.advanceTimersByTimeAsync(ms)));
const online = () => run(() => window.dispatchEvent(new Event('online')));

/** A call that has been open for a while. */
async function openCall() {
  const hook = renderHook(() => useSimulationWebSocket());
  await run(() => hook.result.current.connect(URL));
  await run(() => last().open());
  await wait(60_000);
  return hook;
}

describe('useSimulationWebSocket, on the real library (#320)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    FakeSocket.all = [];
    vi.stubGlobal('WebSocket', FakeSocket);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('comes back by itself, soon then every five seconds', async () => {
    await openCall();
    await run(() => last().close(1006));
    await wait(999);
    expect(FakeSocket.all).toHaveLength(1);
    await wait(1);
    expect(FakeSocket.all).toHaveLength(2);

    await run(() => last().close(1006));
    await wait(4_999);
    expect(FakeSocket.all).toHaveLength(2);
    await wait(1);
    expect(FakeSocket.all).toHaveLength(3);
  });

  it('does not hurry back to a server that drops the call at once', async () => {
    await openCall();
    await run(() => last().close(1006));
    await wait(1_000);
    await run(() => last().open());
    await run(() => last().close(1006));

    await wait(4_999);
    expect(FakeSocket.all).toHaveLength(2);
    await wait(1);
    expect(FakeSocket.all).toHaveLength(3);
  });

  it('opens one socket on demand, in place of the retry to come', async () => {
    const { result } = await openCall();
    await run(() => last().close(1006));

    await run(() => result.current.reconnect());
    expect(FakeSocket.all).toHaveLength(2);
    await run(() => last().open());
    await wait(60_000);

    expect(FakeSocket.all).toHaveLength(2);
    expect(result.current.isConnected).toBe(true);
  });

  it('replaces an attempt that hangs', async () => {
    const { result } = await openCall();
    await run(() => last().close(1006));
    await wait(1_000);
    expect(FakeSocket.live).toHaveLength(1);

    await run(() => result.current.reconnect());
    await run(() => last().open());
    await wait(60_000);

    expect(FakeSocket.live).toEqual([last()]);
    expect(result.current.isConnected).toBe(true);
  });

  it('does not retry a call closed by the server, but opens it on demand', async () => {
    const { result } = await openCall();
    await run(() => last().close(1000));
    await wait(60_000);
    expect(FakeSocket.all).toHaveLength(1);

    await run(() => result.current.reconnect());
    expect(FakeSocket.all).toHaveLength(2);
  });

  it.each([
    ['waiting for the next retry', 1006],
    ['closed by the server', 1000],
  ])('opens again when the network is back (%s)', async (_, code) => {
    await openCall();
    await run(() => last().close(code));
    await online();
    expect(FakeSocket.all).toHaveLength(2);
  });

  it('stays closed once the call is over', async () => {
    const { result } = await openCall();
    await run(() => last().close(1006));
    await run(() => result.current.disconnect());
    await online();
    await wait(60_000);

    expect(FakeSocket.all).toHaveLength(1);
  });

  it('stays closed once the room is left', async () => {
    const { unmount } = await openCall();
    await run(() => last().close(1006));
    unmount();
    await online();
    await wait(60_000);

    expect(FakeSocket.live).toHaveLength(0);
    expect(FakeSocket.all).toHaveLength(1);
  });
});
