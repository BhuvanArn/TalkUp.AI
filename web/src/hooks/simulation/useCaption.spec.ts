import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useCaption } from './useCaption';
import type { RevealSegment, SpeechReveal } from './useWordReveal';

let frames: FrameRequestCallback[];
let clock: number;
const getAudioTime = () => clock;

const at = (seconds: number) => {
  clock = seconds;
  act(() => {
    const pending = frames;
    frames = [];
    pending.forEach((cb) => cb(0));
  });
};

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

const speech = (...segments: RevealSegment[]): SpeechReveal => ({
  id: 1,
  segments,
});

const caption = (reveal: SpeechReveal | null, lastReply: string | null) =>
  renderHook(
    (props: { reveal: SpeechReveal | null; lastReply: string | null }) =>
      useCaption(props.reveal, getAudioTime, props.lastReply),
    { initialProps: { reveal, lastReply } },
  );

describe('useCaption', () => {
  beforeEach(() => {
    frames = [];
    clock = 10;
    mockReducedMotion(false);
    vi.stubGlobal(
      'requestAnimationFrame',
      vi.fn((cb: FrameRequestCallback) => frames.push(cb)),
    );
    vi.stubGlobal('cancelAnimationFrame', vi.fn());
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('is empty before the recruiter’s first words', () => {
    expect(caption(null, null).result.current).toBeNull();
  });

  it('shows one sentence at a time, word by word with the voice', () => {
    const reveal = speech(
      { text: 'Merci Camille.', startTime: 10, duration: 1 },
      { text: 'Et ensuite ?', startTime: 11, duration: 1 },
    );
    const { result } = caption(reveal, 'Merci Camille. Et ensuite ?');
    expect(result.current).toEqual({ said: 'Merci', unsaid: ' Camille.' });

    at(10.9);
    expect(result.current).toEqual({ said: 'Merci Camille.', unsaid: '' });

    at(11.1);
    expect(result.current).toEqual({
      said: 'Et',
      unsaid: ' ensuite\u00a0?',
    });
  });

  it('follows the voice in a reply sent whole', () => {
    const text = 'Merci. Pourquoi ce poste ?';
    const { result } = caption(
      speech({ text, startTime: 10, duration: 2 }),
      text,
    );
    expect(result.current?.said).toBe('Merci.');
    at(11);
    expect(result.current).toMatchObject({ said: 'Pourquoi' });
  });

  it('does not run ahead of the voice with reduced motion', () => {
    mockReducedMotion(true);
    const { result } = caption(
      speech(
        { text: 'Merci Camille.', startTime: 10, duration: 1 },
        { text: 'Et ensuite ?', startTime: null, duration: 0 },
      ),
      'Merci Camille. Et ensuite ?',
    );
    expect(result.current).toEqual({ said: 'Merci', unsaid: ' Camille.' });
  });

  it('keeps the question once she has finished', () => {
    const { result, rerender } = caption(
      speech({ text: 'Et ensuite ?', startTime: 10, duration: 1 }),
      'Et ensuite ?',
    );
    rerender({ reveal: null, lastReply: 'Merci. Et ensuite ?' });
    expect(result.current).toEqual({
      said: 'Et ensuite\u00a0?',
      unsaid: '',
    });
  });

  it('keeps the question over the words that follow it', () => {
    const { result } = caption(
      null,
      'Bien. Quel projet vous a marquée ? Prenez votre temps.',
    );
    expect(result.current?.said).toBe('Quel projet vous a marquée\u00a0?');
  });

  it('keeps her last sentence when she asks nothing', () => {
    const { result } = caption(null, 'Bonjour Camille. Parlez-moi de vous.');
    expect(result.current?.said).toBe('Parlez-moi de vous.');
  });
});
