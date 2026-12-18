/** Interval between VAD level checks (ms). */
export const VAD_TICK_MS = 50;

/**
 * Silence after the last speech frame before the utterance is finalized (ms).
 * A little over common voice-assistant timing (~900 ms): a candidate who
 * pauses longer is not cut off for good, their next words cancel the reply
 * not yet heard and the two parts are answered as one (#321).
 */
export const SILENCE_END_MS = 1100;

/**
 * Shortest utterance (ms): a silence inside it does not end it, so a short
 * burst lasts until the silence after it. Not a noise filter: the STS drops
 * audio with no words.
 */
export const MIN_SPEECH_MS = 300;

/**
 * Voice that tells the candidate went on after a pause (ms), and cancels the
 * reply not heard yet (#321). Shorter than MIN_SPEECH_MS: the cancel has to
 * reach the STS before the reply's first sentence leaves. A breath or a cough
 * that passes it only delays the reply; the recruiter then answers the start
 * of the answer alone.
 */
export const RESUME_SPEECH_MS = 200;

/** Safety cap for a single utterance (ms), even while the candidate speaks. */
export const MAX_UTTERANCE_MS = 30_000;

const NOISE_FLOOR_ALPHA = 0.04;
const SPEECH_THRESHOLD_MULTIPLIER = 4;
const MIN_RMS_THRESHOLD = 0.012;

export function computeRms(samples: Float32Array): number {
  if (samples.length === 0) return 0;
  let sum = 0;
  for (let i = 0; i < samples.length; i++) {
    sum += samples[i] * samples[i];
  }
  return Math.sqrt(sum / samples.length);
}

export function updateNoiseFloor(current: number, sample: number): number {
  return current * (1 - NOISE_FLOOR_ALPHA) + sample * NOISE_FLOOR_ALPHA;
}

export function isSpeechLevel(rms: number, noiseFloor: number): boolean {
  const threshold = Math.max(
    MIN_RMS_THRESHOLD,
    noiseFloor * SPEECH_THRESHOLD_MULTIPLIER,
  );
  return rms >= threshold;
}

/** An utterance being recorded, tick after tick. */
export interface UtteranceState {
  startedAt: number;
  /** First silent tick of the current silence, null while speaking. */
  silenceStartedAt: number | null;
  /** Voice heard so far, in ticks of VAD_TICK_MS. */
  voicedMs: number;
}

/**
 * What a tick changes: `confirmed` once the utterance has RESUME_SPEECH_MS of
 * voice, `end` when it is over (its silence, or MAX_UTTERANCE_MS).
 */
export type UtteranceEvent = 'none' | 'confirmed' | 'end';

/** An utterance starting on a speaking tick. */
export function startUtterance(now: number): UtteranceState {
  return { startedAt: now, silenceStartedAt: null, voicedMs: VAD_TICK_MS };
}

export function stepUtterance(
  state: UtteranceState,
  speaking: boolean,
  now: number,
): { state: UtteranceState; event: UtteranceEvent } {
  if (now - state.startedAt >= MAX_UTTERANCE_MS) return { state, event: 'end' };

  if (speaking) {
    const voicedMs = state.voicedMs + VAD_TICK_MS;
    const confirmed =
      state.voicedMs < RESUME_SPEECH_MS && voicedMs >= RESUME_SPEECH_MS;
    return {
      state: { ...state, silenceStartedAt: null, voicedMs },
      event: confirmed ? 'confirmed' : 'none',
    };
  }

  if (now - state.startedAt < MIN_SPEECH_MS) return { state, event: 'none' };
  if (state.silenceStartedAt === null) {
    return { state: { ...state, silenceStartedAt: now }, event: 'none' };
  }
  if (now - state.silenceStartedAt >= SILENCE_END_MS) {
    return { state, event: 'end' };
  }
  return { state, event: 'none' };
}
