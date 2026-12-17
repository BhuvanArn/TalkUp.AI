import { useMediaQuery } from '@/hooks/ui/useMediaQuery';
import { buildWordTimings, splitWords } from '@/utils/aiSpeechPayload';
import { useEffect, useMemo, useState } from 'react';

/** The recruiter's turn being spoken, on the AudioContext's clock. */
export interface SpeechReveal {
  /** Changes with every turn, so the reveal restarts from the first word. */
  id: number;
  text: string;
  /** AudioContext time (seconds) the voice starts at; null while decoding. */
  startTime: number | null;
  /** Audio length in seconds; 0 while decoding. */
  duration: number;
}

/** What the transcript shows of the turn: the first `shown` words. */
export interface WordReveal {
  text: string;
  words: string[];
  shown: number;
}

/** Audio that never starts (blocked, stuck decoding) shows its text in full. */
export const REVEAL_START_TIMEOUT_MS = 3000;

/**
 * Reveals the recruiter's turn word by word as the voice speaks it, with the
 * timings the avatar's lip-sync uses. Returns null when the text must show in
 * full: no turn playing, reduced motion, or audio that does not start.
 */
export function useWordReveal(
  reveal: SpeechReveal | null,
  getAudioTime: () => number | null,
): WordReveal | null {
  const [progress, setProgress] = useState({ id: -1, shown: 0 });
  const [timedOutId, setTimedOutId] = useState(-1);
  const reducedMotion = useMediaQuery('(prefers-reduced-motion: reduce)');

  // Primitives, so a new object for the same turn does not restart the loop.
  const id = reveal?.id ?? -1;
  const text = reveal?.text ?? '';
  const startTime = reveal?.startTime ?? null;
  const duration = reveal?.duration ?? 0;

  const words = useMemo(() => splitWords(text), [text]);

  useEffect(() => {
    if (id < 0 || reducedMotion) return;

    if (startTime === null) {
      const timer = setTimeout(
        () => setTimedOutId(id),
        REVEAL_START_TIMEOUT_MS,
      );
      return () => clearTimeout(timer);
    }

    const { wtimes } = buildWordTimings(text, duration * 1000);
    let frame = 0;
    let shown = -1;

    const tick = () => {
      const now = getAudioTime();
      if (now === null) return;
      const elapsedMs = (now - startTime) * 1000;
      let count = 0;
      while (count < wtimes.length && wtimes[count] <= elapsedMs) count++;
      if (count !== shown) {
        shown = count;
        setProgress({ id, shown: count });
      }
      if (count < wtimes.length) frame = requestAnimationFrame(tick);
    };
    tick();

    return () => cancelAnimationFrame(frame);
  }, [id, text, startTime, duration, reducedMotion, getAudioTime]);

  if (!reveal || reducedMotion || words.length === 0) return null;
  // Gave up waiting for this turn's audio: it stays in full even if it starts.
  if (timedOutId === reveal.id) return null;
  if (reveal.startTime !== null && reveal.duration <= 0) return null;

  return {
    text: reveal.text,
    words,
    shown: progress.id === reveal.id ? progress.shown : 0,
  };
}
