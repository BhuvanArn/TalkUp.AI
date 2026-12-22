import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  REVEAL_START_TIMEOUT_MS,
  type SpeechReveal,
  useWordReveal,
} from './useWordReveal';

// "un deux trois quatre" over 1.5 s: weights 2/4/5/6 of 17 characters.
const TEXT = 'un deux trois quatre';

let frames: FrameRequestCallback[];
let clock: number | null;
const getAudioTime = () => clock;

const flushFrame = () =>
  act(() => {
    const pending = frames;
    frames = [];
    pending.forEach((cb) => cb(0));
  });

interface Turn {
  id?: number;
  text?: string;
  startTime?: number | null;
  duration?: number;
}

/** A turn of one sentence. */
const started = ({
  id = 1,
  text = TEXT,
  startTime = 10,
  duration = 1.7,
}: Turn = {}): SpeechReveal => ({
  id,
  segments: [{ text, startTime, duration }],
});

const mockReducedMotion = (reduce: boolean) => {
  window.matchMedia = vi.fn((query: string) => ({
    matches: reduce && query.includes('reduce'),
    media: query,
    onchange: null,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(),
  })) as unknown as typeof window.matchMedia;
};

describe('useWordReveal', () => {
  beforeEach(() => {
    frames = [];
    clock = 10;
    mockReducedMotion(false);
    vi.stubGlobal(
      'requestAnimationFrame',
      vi.fn((cb: FrameRequestCallback) => {
        frames.push(cb);
        return frames.length;
      }),
    );
    vi.stubGlobal('cancelAnimationFrame', vi.fn());
  });

  afterEach(() => {
    // Unmount while the animation-frame stubs still exist.
    cleanup();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('shows the full text when nothing is being spoken', () => {
    const { result } = renderHook(() => useWordReveal(null, getAudioTime));
    expect(result.current).toBeNull();
  });

  it('reveals each word when the voice reaches it', () => {
    const { result } = renderHook(() => useWordReveal(started(), getAudioTime));
    expect(result.current).toMatchObject({
      text: TEXT,
      words: ['un', 'deux', 'trois', 'quatre'],
      shown: 1,
    });

    clock = 10.25; // 250 ms: "deux" starts at 200 ms
    flushFrame();
    expect(result.current?.shown).toBe(2);

    clock = 10.65; // "trois" starts at 600 ms, "quatre" at 1100 ms
    flushFrame();
    expect(result.current?.shown).toBe(3);

    clock = 11.2;
    flushFrame();
    expect(result.current?.shown).toBe(4);
    // Every word is out: no more frames.
    expect(frames).toHaveLength(0);
  });

  it('keeps every word back before the voice starts', () => {
    clock = 9.5;
    const { result } = renderHook(() => useWordReveal(started(), getAudioTime));
    expect(result.current?.shown).toBe(0);
  });

  it('keeps every word back while the audio decodes', () => {
    const { result } = renderHook(() =>
      useWordReveal(started({ startTime: null, duration: 0 }), getAudioTime),
    );
    expect(result.current?.shown).toBe(0);
    expect(result.current?.words).toHaveLength(4);
  });

  it('shows the full text when the audio never starts', () => {
    vi.useFakeTimers();
    const { result } = renderHook(() =>
      useWordReveal(started({ startTime: null, duration: 0 }), getAudioTime),
    );
    expect(result.current).not.toBeNull();
    act(() => vi.advanceTimersByTime(REVEAL_START_TIMEOUT_MS));
    expect(result.current).toBeNull();
  });

  it('keeps the full text when the audio starts after the timeout', () => {
    vi.useFakeTimers();
    const { result, rerender } = renderHook(
      ({ reveal }) => useWordReveal(reveal, getAudioTime),
      { initialProps: { reveal: started({ startTime: null, duration: 0 }) } },
    );
    act(() => vi.advanceTimersByTime(REVEAL_START_TIMEOUT_MS));
    rerender({ reveal: started() });
    expect(result.current).toBeNull();
  });

  it('restarts from the first word on the next turn', () => {
    clock = 11.2;
    const { result, rerender } = renderHook(
      ({ reveal }) => useWordReveal(reveal, getAudioTime),
      { initialProps: { reveal: started() } },
    );
    expect(result.current?.shown).toBe(4);

    clock = 20;
    rerender({
      reveal: started({ id: 2, text: 'bonjour Camille', startTime: 20 }),
    });
    expect(result.current).toMatchObject({
      words: ['bonjour', 'Camille'],
      shown: 1,
    });
  });

  it('stops when there is no audio clock any more', () => {
    const { result } = renderHook(() => useWordReveal(started(), getAudioTime));
    clock = null;
    flushFrame();
    expect(result.current?.shown).toBe(1);
    expect(frames).toHaveLength(0);
  });

  it('reveals a reply sentence by sentence, each on its own audio', () => {
    // "un deux" over 1 s from 10 s; "trois" still decoding.
    const reveal: SpeechReveal = {
      id: 1,
      segments: [
        { text: 'un deux', startTime: 10, duration: 1 },
        { text: 'trois', startTime: null, duration: 0 },
      ],
    };
    clock = 12;
    const { result, rerender } = renderHook(
      ({ reveal: turn }) => useWordReveal(turn, getAudioTime),
      { initialProps: { reveal } },
    );
    expect(result.current).toMatchObject({
      text: 'un deux trois',
      shown: 2,
    });
    // The voice of the next sentence is not there yet: no frame to wait on.
    expect(frames).toHaveLength(0);

    rerender({
      reveal: {
        id: 1,
        segments: [
          reveal.segments[0],
          { text: 'trois', startTime: 12.5, duration: 0.5 },
        ],
      },
    });
    expect(result.current?.shown).toBe(2);
    clock = 12.5;
    flushFrame();
    expect(result.current?.shown).toBe(3);
  });

  it('shows the full text under reduced motion', () => {
    mockReducedMotion(true);
    const { result } = renderHook(() => useWordReveal(started(), getAudioTime));
    expect(result.current).toBeNull();
  });

  it('shows the full text when the turn has no words or no audio', () => {
    const { result: blank } = renderHook(() =>
      useWordReveal(started({ text: '   ' }), getAudioTime),
    );
    expect(blank.current).toBeNull();

    const { result: silent } = renderHook(() =>
      useWordReveal(started({ duration: 0 }), getAudioTime),
    );
    expect(silent.current).toBeNull();
  });
});
