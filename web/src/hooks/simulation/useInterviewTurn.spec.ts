import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useAudioPlayback } from './useAudioPlayback';
import {
  LATE_AFTER_MS,
  STUCK_AFTER_MS,
  type UseInterviewTurnProps,
  useInterviewTurn,
} from './useInterviewTurn';

const greeting = { type: 'sts_chunk', data: '{}' };
const timeout = { type: 'error', data: '{"error":"Read timeout"}' };

const live: UseInterviewTurnProps = {
  message: null,
  connection: 'open',
  hasStarted: false,
  isAiSpeaking: false,
  isFarewell: false,
  isAwaitingReply: false,
  isAnswering: false,
  isRecruiterThinking: false,
};

function setup(initial: Partial<UseInterviewTurnProps> = {}) {
  let props = { ...live, ...initial };
  const hook = renderHook((p: UseInterviewTurnProps) => useInterviewTurn(p), {
    initialProps: props,
  });
  const set = (next: Partial<UseInterviewTurnProps>) => {
    props = { ...props, ...next };
    hook.rerender(props);
  };
  return { result: hook.result, set };
}

const wait = (ms: number) => act(() => vi.advanceTimersByTime(ms));

describe('useInterviewTurn (#320)', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('follows a whole exchange', () => {
    const { result, set } = setup({ connection: 'opening' });
    const arriving = {
      turn: 'arriving',
      hasArrived: false,
      isFloorOpen: false,
    };
    expect(result.current).toEqual(arriving);

    set({ connection: 'open' });
    expect(result.current).toEqual(arriving);

    set({ message: greeting, isAiSpeaking: true });
    expect(result.current).toEqual({
      turn: 'recruiter',
      hasArrived: true,
      isFloorOpen: false,
    });

    set({ isAiSpeaking: false });
    expect(result.current).toEqual({
      turn: 'candidate',
      hasArrived: true,
      isFloorOpen: true,
    });

    // The answer left: said at once, not when it is transcribed.
    set({ isAwaitingReply: true });
    expect(result.current.turn).toBe('preparing');

    set({ isRecruiterThinking: true });
    expect(result.current.turn).toBe('preparing');

    set({
      isAiSpeaking: true,
      isAwaitingReply: false,
      isRecruiterThinking: false,
    });
    expect(result.current.turn).toBe('recruiter');
  });

  it('announces no turn after the goodbye', () => {
    const { result, set } = setup({ message: greeting, isAiSpeaking: true });
    expect(result.current.turn).toBe('recruiter');

    set({ isFarewell: true });
    expect(result.current.turn).toBe('farewell');

    // The connection is not needed any more.
    set({ connection: 'retrying' });
    wait(LATE_AFTER_MS);
    expect(result.current.turn).toBe('farewell');
  });

  it('says a late reply, then what to do about it', () => {
    const { result, set } = setup({ message: greeting });
    set({ isAwaitingReply: true });

    wait(LATE_AFTER_MS - 1);
    expect(result.current.turn).toBe('preparing');
    wait(1);
    expect(result.current.turn).toBe('late');
    // Recognised in the meantime: it is still the same wait.
    set({ isRecruiterThinking: true });
    expect(result.current.turn).toBe('late');
    wait(STUCK_AFTER_MS - LATE_AFTER_MS);
    expect(result.current.turn).toBe('stuck');

    // The candidate repeats: the floor is theirs again.
    set({ isAwaitingReply: false, isRecruiterThinking: false });
    expect(result.current.turn).toBe('candidate');
    set({ isAwaitingReply: true });
    expect(result.current.turn).toBe('preparing');
    wait(LATE_AFTER_MS);
    expect(result.current.turn).toBe('late');
  });

  it('does not count the time the recruiter speaks as a wait', () => {
    const { result, set } = setup({ message: greeting });
    set({ isAwaitingReply: true });
    wait(LATE_AFTER_MS - 1);
    set({ isAiSpeaking: true, isAwaitingReply: false });
    wait(STUCK_AFTER_MS);
    expect(result.current.turn).toBe('recruiter');
    set({ isAiSpeaking: false });
    expect(result.current.turn).toBe('candidate');
  });

  it('keeps the floor closed when the greeting does not come', () => {
    const { result, set } = setup();

    wait(LATE_AFTER_MS);
    expect(result.current).toEqual({
      turn: 'arrivingLate',
      hasArrived: false,
      isFloorOpen: false,
    });
    wait(STUCK_AFTER_MS - LATE_AFTER_MS);
    expect(result.current).toEqual({
      turn: 'arrivingStuck',
      hasArrived: false,
      isFloorOpen: false,
    });

    // The core gives up after two minutes.
    set({ message: timeout });
    expect(result.current).toEqual({
      turn: 'arrivingStuck',
      hasArrived: false,
      isFloorOpen: false,
    });
    // It came all the same.
    set({ message: greeting });
    expect(result.current).toEqual({
      turn: 'candidate',
      hasArrived: true,
      isFloorOpen: true,
    });
  });

  it('says at once that the service is down', () => {
    const { result, set } = setup();

    set({
      message: {
        type: 'error',
        data: '{"error":"STS connection not available"}',
      },
    });

    expect(result.current.turn).toBe('arrivingStuck');
  });

  it('gives the floor when only the voice of the greeting failed', () => {
    const { result, set } = setup();

    set({
      message: {
        type: 'error',
        data: '{"type":"warning","text":"Erreur temporaire lors de l\'accueil. Vous pouvez commencer a parler."}',
      },
    });

    expect(result.current).toEqual({
      turn: 'candidate',
      hasArrived: true,
      isFloorOpen: true,
    });
  });

  it('waits for no greeting from a message that is not one', () => {
    const { result, set } = setup();

    set({ message: { type: 'pong' } });

    expect(result.current.turn).toBe('arriving');
  });

  it('waits again after a lost connection, whatever the last message was', () => {
    const { result, set } = setup({ message: greeting });
    expect(result.current.turn).toBe('candidate');
    set({ hasStarted: true });

    const back = {
      turn: 'reconnecting',
      hasArrived: false,
      isFloorOpen: false,
    };
    set({ connection: 'retrying' });
    expect(result.current).toEqual(back);
    set({ connection: 'open' });
    expect(result.current).toEqual(back);
    // The greeting was already said: session_start gets an empty result.
    set({ message: { type: 'sts_result', data: '{}' } });
    expect(result.current).toEqual({
      turn: 'candidate',
      hasArrived: true,
      isFloorOpen: true,
    });
  });

  it.each<[string, Partial<UseInterviewTurnProps>]>([
    ['half spoken', { isAnswering: true }],
    ['waiting for its reply', { isAwaitingReply: true }],
    ['heard, before its reply', { isRecruiterThinking: true }],
  ])('asks again for an answer lost with the connection: %s', (_, answer) => {
    const { result, set } = setup({ message: greeting, hasStarted: true });
    set(answer);

    // The other hooks forget the answer a render later.
    set({ connection: 'retrying' });
    set({
      isAnswering: false,
      isAwaitingReply: false,
      isRecruiterThinking: false,
    });
    expect(result.current.turn).toBe('reconnecting');
    set({ connection: 'open' });
    set({ message: { type: 'sts_result', data: '{}' } });
    expect(result.current).toEqual({
      turn: 'repeat',
      hasArrived: true,
      isFloorOpen: true,
    });

    set({ isAwaitingReply: true });
    expect(result.current.turn).toBe('preparing');
    set({ isAwaitingReply: false });
    expect(result.current.turn).toBe('candidate');
  });

  it('resumes an interview under way, even without an answer', () => {
    // After a page reload.
    const { result, set } = setup({ hasStarted: true });
    expect(result.current.turn).toBe('reconnecting');

    wait(STUCK_AFTER_MS);
    expect(result.current.turn).toBe('reconnectingLate');
    set({ message: timeout });
    expect(result.current).toEqual({
      turn: 'candidate',
      hasArrived: true,
      isFloorOpen: true,
    });
  });

  it('never opens the floor between the arrival and the first words', () => {
    vi.stubGlobal('AudioContext', function AudioContextStub() {
      return {
        state: 'running',
        currentTime: 0,
        destination: {},
        createGain: () => ({ gain: { value: 1 }, connect: vi.fn() }),
        decodeAudioData: () => new Promise(() => {}),
      };
    });
    const seen: string[] = [];
    const { rerender } = renderHook(
      ({ message }: { message: unknown }) => {
        const playback = useAudioPlayback({ message });
        const { turn } = useInterviewTurn({ ...live, ...playback, message });
        seen.push(turn);
      },
      { initialProps: { message: null as unknown } },
    );

    rerender({
      message: {
        type: 'sts_chunk',
        data: '{"index":0,"text":"Bonjour.","audio_chunks":["QUFB"]}',
      },
    });

    expect([...new Set(seen)]).toEqual(['arriving', 'recruiter']);
    vi.unstubAllGlobals();
  });

  it('offers to resume when the connection does not come back soon', () => {
    const { result, set } = setup({ message: greeting, hasStarted: true });

    set({ connection: 'retrying' });
    wait(LATE_AFTER_MS - 1);
    expect(result.current.turn).toBe('reconnecting');
    wait(1);
    expect(result.current).toEqual({
      turn: 'disconnected',
      hasArrived: false,
      isFloorOpen: false,
    });

    set({ connection: 'open' });
    expect(result.current.turn).toBe('reconnecting');
  });

  it('offers to resume again when the new attempt hangs', () => {
    const { result, set } = setup({ message: greeting, hasStarted: true });
    set({ connection: 'closed' });
    expect(result.current.turn).toBe('disconnected');

    set({ connection: 'opening' });
    wait(LATE_AFTER_MS - 1);
    expect(result.current.turn).toBe('reconnecting');
    wait(1);
    expect(result.current.turn).toBe('disconnected');
  });

  it('counts no wait before the call begins, in the queue', () => {
    const { result, set } = setup({ connection: 'idle' });
    wait(STUCK_AFTER_MS);
    expect(result.current.turn).toBe('arriving');

    set({ connection: 'opening' });
    expect(result.current.turn).toBe('arriving');
    wait(LATE_AFTER_MS);
    expect(result.current.turn).toBe('unreachable');
  });

  it('speaks of no saved answer when the call never started', () => {
    const { result, set } = setup({ connection: 'opening' });

    set({ connection: 'retrying' });
    wait(LATE_AFTER_MS);
    expect(result.current.turn).toBe('unreachable');

    set({ connection: 'closed' });
    expect(result.current.turn).toBe('unreachable');
  });

  it('offers to resume at once when the server closed the call', () => {
    const { result, set } = setup({ message: greeting, hasStarted: true });

    set({ connection: 'closed' });

    expect(result.current.turn).toBe('disconnected');
  });

  it('does not carry the delay of a reply over to a lost connection', () => {
    const { result, set } = setup({ message: greeting, hasStarted: true });
    set({ isAwaitingReply: true });
    wait(STUCK_AFTER_MS);
    expect(result.current.turn).toBe('stuck');

    set({ connection: 'retrying', isAwaitingReply: false });

    expect(result.current.turn).toBe('reconnecting');
  });
});
