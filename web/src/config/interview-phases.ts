import type { ParseKeys } from 'i18next';

/**
 * Phase ids sent by the AI with each answer, in interview order
 * (`ai/microservices/speech-to-speech/engine/interview_flow.py`, PHASES).
 */
export const INTERVIEW_PHASES = [
  'presentation',
  'background',
  'skills',
  'motivation',
  'questions',
  'closing',
] as const;

export type InterviewPhase = (typeof INTERVIEW_PHASES)[number];

export const INTERVIEW_PHASE_LABEL_KEYS: Record<
  InterviewPhase,
  ParseKeys<'app'>
> = {
  presentation: 'simulations.phases.presentation',
  background: 'simulations.phases.background',
  skills: 'simulations.phases.skills',
  motivation: 'simulations.phases.motivation',
  questions: 'simulations.phases.questions',
  closing: 'simulations.phases.closing',
};

/** What the interview aims at. Nothing is cut when it runs out. */
export const INTERVIEW_DURATION_SECONDS = 15 * 60;

/** From here the time left is shown as a warning. */
export const INTERVIEW_WARNING_SECONDS = 2 * 60;

export function isInterviewPhase(value: unknown): value is InterviewPhase {
  return (INTERVIEW_PHASES as readonly unknown[]).includes(value);
}

/** The furthest of two phases: the step track never goes back. */
export function latestPhase(
  current: InterviewPhase,
  next: InterviewPhase | null | undefined,
): InterviewPhase {
  if (!next) return current;
  return INTERVIEW_PHASES.indexOf(next) > INTERVIEW_PHASES.indexOf(current)
    ? next
    : current;
}
