import type { RoadmapTopic, SimulationSummary } from './types';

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
 * The candidate called the step ready, then a simulation went otherwise. The
 * mark does not move by itself: they say whether to work on it again.
 */
export const isContested = ({ ready, practice }: RoadmapTopic) =>
  ready && practice?.verdict === 'to_improve' && !practice.answered;

/** Went badly in the last simulation, and not dealt with since. */
export const isWeak = (topic: RoadmapTopic) =>
  isContested(topic) ||
  (!topic.ready && topic.practice?.verdict === 'to_improve');

/** Went well in the last simulation, but the candidate has not marked it. */
export const isToConfirm = ({ ready, practice }: RoadmapTopic) =>
  !ready && practice?.verdict === 'solid' && !practice.answered;

/** Not ready yet, or contested by the last simulation: work is left on it. */
export const needsWork = (topic: RoadmapTopic) =>
  isContested(topic) || (!topic.ready && !isToConfirm(topic));

/**
 * What to do now: first what the last simulation showed to be weak, then the
 * priorities, one simulation, and the other steps. The order is advice,
 * nothing is locked: a step marked ready out of turn is skipped when its turn
 * comes.
 */
export const currentPosition = (
  topics: RoadmapTopic[],
  simulationsDone: number,
): PathPosition => {
  const { priorities, others } = splitSteps(topics);
  const next = (steps: RoadmapTopic[]) => steps.find((step) => !step.ready);

  const weak = topics.find(isWeak);
  if (weak) return { kind: 'step', title: weak.title };
  const priority = next(priorities);
  if (priority) return { kind: 'step', title: priority.title };
  if (simulationsDone === 0) return { kind: 'simulation' };
  const other = next(others);
  if (other) return { kind: 'step', title: other.title };
  return { kind: 'arrived' };
};

/** This many days before the interview, or fewer, the path speaks of the time
 * left. It stays whole: it says where to start, it removes nothing. */
export const NEAR_DAYS = 3;

/** How close the interview is; null when the path has nothing to say of it. */
export const interviewCloseness = (
  days: number | null,
): 'today' | 'near' | null => {
  if (days === 0) return 'today';
  return days !== null && days > 0 && days <= NEAR_DAYS ? 'near' : null;
};

/** Shorter than this and with no analyzed answer, a simulation was only opened. */
const MIN_SIMULATION_SECONDS = 60;

/**
 * The simulation took place. One cut short without an analysis is in the list
 * only while the server matches it to the path.
 */
export const tookPlace = ({ status, analysis }: SimulationSummary) =>
  status === 'completed' || analysis !== null;

/**
 * The simulations that count as a rehearsal. The room marks a simulation
 * completed however it is left, so one opened and closed is listed too: it
 * must not tick this stop of the path. The length counts for one whose
 * analysis is missing; it includes a wait in the queue, so it may be long for
 * one barely started.
 */
export const countSimulations = (simulations: SimulationSummary[]) =>
  simulations
    .filter(tookPlace)
    .filter(
      ({ analysis, durationSeconds }) =>
        analysis !== null || (durationSeconds ?? 0) >= MIN_SIMULATION_SECONDS,
    ).length;

/** When the last simulation that touched the path took place, ISO 8601. */
export const lastPracticeDate = (topics: RoadmapTopic[]) =>
  topics
    .flatMap(({ practice }) => practice?.date ?? [])
    .sort()
    .at(-1);

/**
 * What the last simulation said of the path, until the candidate has dealt
 * with each of its verdicts: they marked the step since, or it was solid and
 * already ready. Null when there is nothing new to say.
 */
export const lastReview = (topics: RoadmapTopic[]) => {
  const date = lastPracticeDate(topics);
  if (!date) return null;
  const touched = topics.filter(({ practice }) => practice?.date === date);
  const news = touched.some(
    ({ ready, practice }) =>
      !practice?.answered && !(ready && practice?.verdict === 'solid'),
  );
  if (!news) return null;
  const solid = touched.filter(
    ({ practice }) => practice?.verdict === 'solid',
  ).length;
  return { date, solid, toImprove: touched.length - solid };
};

/** No step says how to work on it: an older roadmap, or a poor answer of the AI. */
export const lacksGuidance = (topics: RoadmapTopic[]) =>
  topics.length > 0 &&
  topics.every((topic) => topic.actions.length === 0 && !topic.question);
