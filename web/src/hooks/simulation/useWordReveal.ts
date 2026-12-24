import { useMediaQuery } from '@/hooks/ui/useMediaQuery';
import { buildWordTimings, splitWords } from '@/utils/aiSpeechPayload';
import { useEffect, useMemo, useState } from 'react';

/** A sentence of the turn, on the AudioContext's clock. */
export interface RevealSegment {
  text: string;
  /** AudioContext time (seconds) the voice starts at; null while decoding. */
  startTime: number | null;
  /** Audio length in seconds; 0 while decoding. */
  duration: number;
}

/**
 * The recruiter's turn being spoken. A reply sent whole has one segment; a
 * reply sent sentence by sentence gains one per sentence as they arrive.
 */
export interface SpeechReveal {
  /** Changes with every turn, so the reveal restarts from the first word. */
  id: number;
  segments: RevealSegment[];
}

/** What the transcript shows of the turn: the first `shown` words. */
export interface WordReveal {
  text: string;
  words: string[];
  shown: number;
}

/** Audio that never starts (blocked, stuck decoding) shows its text in full. */
export const REVEAL_START_TIMEOUT_MS = 3000;

/** The whole text of a turn, as the transcript shows it. */
export function revealText(segments: RevealSegment[]): string {
  return segments.map((segment) => segment.text).join(' ');
}

/**
 * When each word is heard, in ms on the AudioContext's clock. Words of a
 * sentence still decoding come at Infinity: they wait for their audio.
 */
function wordTimes(segments: RevealSegment[]): number[] {
  return segments.flatMap((segment) => {
    if (segment.startTime === null) {
      return splitWords(segment.text).map(() => Number.POSITIVE_INFINITY);
    }
    const start = segment.startTime * 1000;
    return buildWordTimings(segment.text, segment.duration * 1000).wtimes.map(
      (time) => start + time,
    );
  });
}

/**
 * Reveals the recruiter's turn word by word as the voice speaks it, with the
 * timings the avatar's lip-sync uses. Returns null when the text must show in
 * full: no turn playing, reduced motion, or audio that does not start.
 */
export function useWordReveal(
  reveal: SpeechReveal | null,
  getAudioTime: () => number | null,
  /** `withReducedMotion`: follows the voice even then, for the captions. */
  { withReducedMotion = false }: { withReducedMotion?: boolean } = {},
): WordReveal | null {
  const [progress, setProgress] = useState({ id: -1, shown: 0 });
  const [timedOutId, setTimedOutId] = useState(-1);
  const prefersReducedMotion = useMediaQuery(
    '(prefers-reduced-motion: reduce)',
  );
  const reducedMotion = prefersReducedMotion && !withReducedMotion;

  // Primitives, so a new object for the same turn does not restart the loop.
  const id = reveal?.id ?? -1;
  const segmentsKey = JSON.stringify(reveal?.segments ?? []);
  const segments = useMemo(
    () => JSON.parse(segmentsKey) as RevealSegment[],
    [segmentsKey],
  );
  const text = useMemo(() => revealText(segments), [segments]);
  const words = useMemo(() => splitWords(text), [text]);
  const firstStart = segments[0]?.startTime ?? null;

  useEffect(() => {
    if (id < 0 || reducedMotion || segments.length === 0) return;
    if (firstStart !== null) return;
    const timer = setTimeout(() => setTimedOutId(id), REVEAL_START_TIMEOUT_MS);
    return () => clearTimeout(timer);
  }, [id, reducedMotion, segments.length, firstStart]);

  useEffect(() => {
    if (id < 0 || reducedMotion || firstStart === null) return;

    const times = wordTimes(segments);
    let frame = 0;
    let shown = -1;

    const tick = () => {
      const now = getAudioTime();
      if (now === null) return;
      const elapsedMs = now * 1000;
      let count = 0;
      while (count < times.length && times[count] <= elapsedMs) count++;
      if (count !== shown) {
        shown = count;
        setProgress({ id, shown: count });
      }
      // Words still decoding wait for the next segment update.
      if (count < times.length && Number.isFinite(times[count])) {
        frame = requestAnimationFrame(tick);
      }
    };
    tick();

    return () => cancelAnimationFrame(frame);
  }, [id, segments, firstStart, reducedMotion, getAudioTime]);

  if (!reveal || reducedMotion || words.length === 0) return null;
  // Gave up waiting for this turn's audio: it stays in full even if it starts.
  if (timedOutId === reveal.id) return null;
  if (
    reveal.segments.some(
      (segment) => segment.startTime !== null && segment.duration <= 0,
    )
  ) {
    return null;
  }

  return {
    text,
    words,
    shown: progress.id === reveal.id ? progress.shown : 0,
  };
}
