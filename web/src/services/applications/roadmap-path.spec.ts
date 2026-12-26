import { describe, expect, it } from 'vitest';

import { currentPosition, lacksGuidance, splitSteps } from './roadmap-path';
import type { RoadmapTopic } from './types';

const step = (title: string, ready = false): RoadmapTopic => ({
  title,
  priority: 'HIGH',
  rationale: '',
  gap: false,
  actions: ['Do it.'],
  question: '',
  ready,
});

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
