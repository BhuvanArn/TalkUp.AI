import { describe, expect, it } from 'vitest';

import {
  currentPosition,
  isContested,
  lacksGuidance,
  lastReview,
  splitSteps,
} from './roadmap-path';
import type { RoadmapPractice, RoadmapTopic } from './types';

const step = (title: string, ready = false): RoadmapTopic => ({
  title,
  priority: 'HIGH',
  rationale: '',
  gap: false,
  actions: ['Do it.'],
  question: '',
  ready,
});

const practice = (
  verdict: RoadmapPractice['verdict'],
  extra: Partial<RoadmapPractice> = {},
): RoadmapPractice => ({
  interview_id: 'i1',
  date: '2026-06-14T10:00:00.000Z',
  verdict,
  quote: 'we restarted it',
  feedback: 'Say how you found the cause.',
  answered: false,
  ...extra,
});

const tested = (
  title: string,
  ready: boolean,
  verdict: RoadmapPractice['verdict'],
  extra?: Partial<RoadmapPractice>,
) => ({ ...step(title, ready), practice: practice(verdict, extra) });

describe('splitSteps', () => {
  it('puts the first two steps before the simulation', () => {
    const { priorities, others } = splitSteps([
      step('a'),
      step('b'),
      step('c'),
    ]);
    expect(priorities.map((topic) => topic.title)).toEqual(['a', 'b']);
    expect(others.map((topic) => topic.title)).toEqual(['c']);
  });

  it('leaves nothing after the simulation on a short path', () => {
    expect(splitSteps([step('a')]).others).toEqual([]);
  });
});

describe('currentPosition', () => {
  it('starts at the first step', () => {
    expect(currentPosition([step('a'), step('b')], 0)).toEqual({
      kind: 'step',
      title: 'a',
    });
  });

  it('skips a priority marked ready out of turn', () => {
    expect(currentPosition([step('a', true), step('b')], 0)).toEqual({
      kind: 'step',
      title: 'b',
    });
  });

  it('asks for a simulation once the priorities are ready', () => {
    const topics = [step('a', true), step('b', true), step('c')];
    expect(currentPosition(topics, 0)).toEqual({ kind: 'simulation' });
  });

  it('goes on to the other steps once a simulation is done', () => {
    const topics = [step('a', true), step('b', true), step('c')];
    expect(currentPosition(topics, 1)).toEqual({ kind: 'step', title: 'c' });
  });

  it('keeps the priorities first, even after a simulation', () => {
    expect(currentPosition([step('a'), step('b')], 3)).toEqual({
      kind: 'step',
      title: 'a',
    });
  });

  it('does not arrive before the simulation', () => {
    const topics = [step('a', true), step('b', true), step('c', true)];
    expect(currentPosition(topics, 0)).toEqual({ kind: 'simulation' });
    expect(currentPosition(topics, 1)).toEqual({ kind: 'arrived' });
  });
});

describe('after a simulation', () => {
  it('puts first a step that went badly, ready or not', () => {
    const last = tested('c', false, 'to_improve');
    expect(currentPosition([step('a'), step('b'), last], 1)).toEqual({
      kind: 'step',
      title: 'c',
    });
    const contested = tested('b', true, 'to_improve');
    expect(isContested(contested)).toBe(true);
    expect(currentPosition([step('a'), contested, last], 1)).toEqual({
      kind: 'step',
      title: 'b',
    });
  });

  it('moves on once the candidate kept it or worked on it', () => {
    const kept = tested('a', true, 'to_improve', { answered: true });
    expect(isContested(kept)).toBe(false);
    expect(currentPosition([kept, step('b')], 1)).toEqual({
      kind: 'step',
      title: 'b',
    });
  });

  it('never skips a solid step the candidate has not marked', () => {
    expect(currentPosition([tested('a', false, 'solid')], 1)).toEqual({
      kind: 'step',
      title: 'a',
    });
  });

  it('counts the verdicts of the last simulation only', () => {
    const before = { date: '2026-06-01T10:00:00.000Z', interview_id: 'i0' };
    expect(
      lastReview([
        tested('a', true, 'solid'),
        tested('b', false, 'to_improve'),
        tested('c', false, 'to_improve', before),
        step('d'),
      ]),
    ).toEqual({ date: '2026-06-14T10:00:00.000Z', solid: 1, toImprove: 1 });
  });

  it('has nothing new to say once every verdict is dealt with', () => {
    expect(lastReview([step('a')])).toBeNull();
    expect(
      lastReview([
        tested('a', true, 'solid'),
        tested('b', true, 'to_improve', { answered: true }),
      ]),
    ).toBeNull();
    expect(lastReview([tested('a', false, 'solid')])).not.toBeNull();
  });
});

describe('lacksGuidance', () => {
  const bare = { ...step('a'), actions: [], question: '' };

  it('spots a roadmap written before the how-to', () => {
    expect(lacksGuidance([bare, { ...bare, title: 'b' }])).toBe(true);
  });

  it('is false as soon as one step has an action or a question', () => {
    expect(lacksGuidance([bare, step('b')])).toBe(false);
    expect(lacksGuidance([{ ...bare, question: 'Why?' }])).toBe(false);
  });

  it('is false without steps: there is nothing to complete', () => {
    expect(lacksGuidance([])).toBe(false);
  });
});
