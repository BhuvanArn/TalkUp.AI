import type { RoadmapTopic } from './types';

/**
 * How many steps come before the first simulation: enough to walk in with the
 * essentials, few enough to be done in one evening. The server puts the most
 * pressing steps first.
 */
export const PRIORITY_COUNT = 2;

/** Where the candidate is on the path: a step, the simulation, or arrived. */
export type PathPosition =
  | { kind: 'step'; title: string }
  | { kind: 'simulation' }
  | { kind: 'arrived' };

export const splitSteps = (topics: RoadmapTopic[]) => ({
  priorities: topics.slice(0, PRIORITY_COUNT),
  others: topics.slice(PRIORITY_COUNT),
});

/**
 * What to do now: the priorities, one simulation, then the other steps. The
 * order is advice, nothing is locked: a step marked ready out of turn is
 * skipped when its turn comes.
 */
export const currentPosition = (
  topics: RoadmapTopic[],
  simulationsDone: number,
): PathPosition => {
  const { priorities, others } = splitSteps(topics);
  const next = (steps: RoadmapTopic[]) => steps.find((step) => !step.ready);

  const priority = next(priorities);
  if (priority) return { kind: 'step', title: priority.title };
  if (simulationsDone === 0) return { kind: 'simulation' };
  const other = next(others);
  if (other) return { kind: 'step', title: other.title };
  return { kind: 'arrived' };
};

/** A roadmap written before the steps said how to work on them. */
export const lacksGuidance = (topics: RoadmapTopic[]) =>
  topics.length > 0 &&
  topics.every((topic) => topic.actions.length === 0 && !topic.question);
