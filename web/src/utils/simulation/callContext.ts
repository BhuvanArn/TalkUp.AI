import { isInterviewPhase } from '@/config/interview-phases';
import type { InterviewPhase } from '@/config/interview-phases';
import {
  type RecruiterPersonaId,
  isRecruiterPersonaId,
} from '@/config/recruiter-personas';

import { STORAGE_KEYS } from './storage-keys';

/**
 * What the room needs to come back after a page reload, next to the interview
 * id that `useInterviewSession` already keeps in localStorage.
 */
export interface CallContext {
  applicationId: string;
  personaId: RecruiterPersonaId;
  cameraOn: boolean;
  /** When the recruiter arrived (epoch ms), the origin of the time left. */
  startedAt: number | null;
  phase: InterviewPhase;
  /** Answers the candidate gave so far. */
  answers: number;
  /** The interview this call belongs to, once the server created it. */
  interviewId?: string;
}

const CALL_KEY = 'talkup.simulation.call';

export function saveCallContext(context: CallContext): void {
  try {
    localStorage.setItem(CALL_KEY, JSON.stringify(context));
  } catch {
    // Storage blocked: the call works, it only cannot survive a reload.
  }
}

export function clearCallContext(): void {
  try {
    localStorage.removeItem(CALL_KEY);
  } catch {
    // ignore
  }
}

/** The call to resume on this page, if a reload interrupted one. */
export function readResumableCall(applicationId: string): CallContext | null {
  try {
    const interviewId = localStorage.getItem(STORAGE_KEYS.INTERVIEW_ID);
    if (!interviewId) return null;
    const raw = localStorage.getItem(CALL_KEY);
    if (!raw) return null;
    const context = JSON.parse(raw) as Partial<CallContext> | null;
    if (
      !context ||
      context.applicationId !== applicationId ||
      context.interviewId !== interviewId ||
      !isRecruiterPersonaId(context.personaId) ||
      !isInterviewPhase(context.phase)
    ) {
      return null;
    }
    return {
      applicationId,
      interviewId,
      personaId: context.personaId,
      cameraOn: context.cameraOn === true,
      startedAt:
        typeof context.startedAt === 'number' ? context.startedAt : null,
      phase: context.phase,
      answers: typeof context.answers === 'number' ? context.answers : 0,
    };
  } catch {
    return null;
  }
}
