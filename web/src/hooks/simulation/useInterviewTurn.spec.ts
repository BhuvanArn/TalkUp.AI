import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  LATE_AFTER_MS,
  STUCK_AFTER_MS,
  type UseInterviewTurnProps,
  useInterviewTurn,
} from './useInterviewTurn';

const greeting = { type: 'sts_chunk', data: '{}' };

const live: UseInterviewTurnProps = {
  message: null,
  connection: 'open',
  isAiSpeaking: false,
  isAwaitingReply: false,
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

    // The answer left, nobody knows yet if it was speech or a noise.
    set({ isAwaitingReply: true });
    expect(result.current.turn).toBe('candidate');

    set({ isRecruiterThinking: true });
    expect(result.current.turn).toBe('preparing');

    set({
      isAiSpeaking: true,
      isAwaitingReply: false,
      isRecruiterThinking: false,
    });
    expect(result.current.turn).toBe('recruiter');
  });

  it('says a late reply, then what to do about it', () => {
    const { result, set } = setup({ message: greeting });
    set({ isAwaitingReply: true });

    wait(LATE_AFTER_MS - 1);
    expect(result.current.turn).toBe('candidate');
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
    expect(result.current.turn).toBe('candidate');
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

  it('keeps the floor closed until the greeting comes or fails', () => {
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
    set({ message: { type: 'error', data: '{}' } });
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

  it('says a connection that never opened, and one that is lost for good', () => {
    const { result, set } = setup({ connection: 'opening' });

    set({ connection: 'retrying' });
    expect(result.current.turn).toBe('reconnecting');
    set({ connection: 'gone' });
    expect(result.current).toEqual({
      turn: 'disconnected',
      hasArrived: false,
      isFloorOpen: false,
    });
  });
});
