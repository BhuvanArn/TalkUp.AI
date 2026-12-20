import { describe, expect, it } from 'vitest';

import {
  MAX_UTTERANCE_MS,
  MIN_SPEECH_MS,
  RESUME_SPEECH_MS,
  SILENCE_END_MS,
  type UtteranceEvent,
  type UtteranceState,
  VAD_TICK_MS,
  computeRms,
  isSpeechLevel,
  startUtterance,
  stepUtterance,
  updateNoiseFloor,
} from './voiceActivity';

describe('voiceActivity', () => {
  it('computeRms returns 0 for silence', () => {
    expect(computeRms(new Float32Array(128))).toBe(0);
  });

  it('computeRms increases with signal amplitude', () => {
    const quiet = new Float32Array(128).fill(0.01);
    const loud = new Float32Array(128).fill(0.2);
    expect(computeRms(loud)).toBeGreaterThan(computeRms(quiet));
  });

  it('isSpeechLevel respects adaptive noise floor', () => {
    expect(isSpeechLevel(0.005, 0.01)).toBe(false);
    expect(isSpeechLevel(0.08, 0.01)).toBe(true);
  });

  it('updateNoiseFloor tracks ambient level', () => {
    const next = updateNoiseFloor(0.01, 0.05);
    expect(next).toBeGreaterThan(0.01);
    expect(next).toBeLessThan(0.05);
  });
});

/**
 * Runs an utterance tick by tick: `voice(ms)` says whether the candidate
 * speaks `ms` after it started. Returns the events with their time, up to
 * the end or `until`.
 */
function run(
  voice: (ms: number) => boolean,
  until = MAX_UTTERANCE_MS + 1000,
): Array<[number, UtteranceEvent]> {
  const events: Array<[number, UtteranceEvent]> = [];
  let state: UtteranceState = startUtterance(0);
  for (let ms = VAD_TICK_MS; ms <= until; ms += VAD_TICK_MS) {
    const step = stepUtterance(state, voice(ms), ms);
    state = step.state;
    if (step.event !== 'none') events.push([ms, step.event]);
    if (step.event === 'end') break;
  }
  return events;
}

const speaksFor = (ms: number) => (at: number) => at < ms;

describe('utterance thresholds (#321)', () => {
  it('waits a little longer than a voice assistant before ending a turn', () => {
    expect(SILENCE_END_MS).toBe(1100);
    expect(MIN_SPEECH_MS).toBe(300);
    expect(RESUME_SPEECH_MS).toBe(200);
    expect(MAX_UTTERANCE_MS).toBe(30_000);
  });

  it('confirms speech once it has RESUME_SPEECH_MS of voice', () => {
    // The tick that starts the utterance counts as its first VAD_TICK_MS.
    expect(run(speaksFor(2000))[0]).toEqual([
      RESUME_SPEECH_MS - VAD_TICK_MS,
      'confirmed',
    ]);
  });

  it('does not confirm a click', () => {
    expect(run(speaksFor(150)).map(([, event]) => event)).toEqual(['end']);
  });

  it('counts voice across short gaps to confirm', () => {
    // 100 ms of voice, 100 ms of silence, and so on.
    const events = run((at) => Math.floor(at / 100) % 2 === 0, 2000);
    expect(events[0]).toEqual([250, 'confirmed']);
  });

  it('ends the turn SILENCE_END_MS after the voice stops', () => {
    const events = run(speaksFor(2000));
    expect(events.at(-1)).toEqual([2000 + SILENCE_END_MS, 'end']);
  });

  it('keeps the turn through a pause shorter than SILENCE_END_MS', () => {
    // 1 s of voice, a 1 s pause, then 1 s more.
    const voice = (at: number) => at < 1000 || (at >= 2000 && at < 3000);
    expect(run(voice).at(-1)).toEqual([3000 + SILENCE_END_MS, 'end']);
  });

  it('ends a turn cut by a longer pause: the next words cancel the reply', () => {
    const voice = (at: number) => at < 1000 || at >= 2500;
    expect(run(voice).at(-1)).toEqual([1000 + SILENCE_END_MS, 'end']);
  });

  it('cuts an utterance at MAX_UTTERANCE_MS even while the voice goes on', () => {
    expect(run(() => true).at(-1)).toEqual([MAX_UTTERANCE_MS, 'end']);
  });
});
