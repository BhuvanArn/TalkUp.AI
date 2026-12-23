import { useEffect, useRef, useState } from 'react';

/** Who has the floor, and what is being waited for when nobody does. */
export type InterviewTurn =
  | 'arriving'
  | 'arrivingLate'
  | 'arrivingStuck'
  | 'recruiter'
  | 'candidate'
  | 'preparing'
  | 'late'
  | 'stuck'
  | 'reconnecting';

/** A wait longer than this is said: nearly every reply comes before. */
export const LATE_AFTER_MS = 15_000;
/** After this long, the candidate is told what they can do about it. */
export const STUCK_AFTER_MS = 40_000;

/** What ends the wait for the greeting: its first words, or its failure. */
const ARRIVAL_TYPES = new Set(['sts_chunk', 'sts_result', 'error']);

type Delay = 'none' | 'late' | 'stuck';

/** How long the current wait has lasted, from the moment it began. */
function useDelay(waitingFor: string | null): Delay {
  const [delay, setDelay] = useState<Delay>('none');

  useEffect(() => {
    setDelay('none');
    if (!waitingFor) return;
    const late = window.setTimeout(() => setDelay('late'), LATE_AFTER_MS);
    const stuck = window.setTimeout(() => setDelay('stuck'), STUCK_AFTER_MS);
    return () => {
      window.clearTimeout(late);
      window.clearTimeout(stuck);
    };
  }, [waitingFor]);

  return delay;
}

export interface UseInterviewTurnProps {
  /** Latest message from the core, as useSimulationWebSocket parses it. */
  message: unknown;
  /** The call is live and its socket is open. */
  connected: boolean;
  isAiSpeaking: boolean;
  /** An answer left and its reply has neither started nor failed. */
  isAwaitingReply: boolean;
  /** The answer was heard: the recruiter works on the reply. */
  isRecruiterThinking: boolean;
}

export interface UseInterviewTurnReturn {
  turn: InterviewTurn;
  /**
   * The recruiter came: what the candidate says now is an answer. Before, it
   * would wait behind the greeting and get a reply of its own.
   */
  hasArrived: boolean;
}

/**
 * Whose turn it is (issue 320). The candidate has to know, at any time, whether the
 * app listens to them, and a reply that does not come has to say so long
 * before the core gives up on it (five minutes).
 */
export function useInterviewTurn({
  message,
  connected,
  isAiSpeaking,
  isAwaitingReply,
  isRecruiterThinking,
}: UseInterviewTurnProps): UseInterviewTurnReturn {
  const [hasGreeted, setHasGreeted] = useState(false);
  /** Kept across a lost connection: the recruiter is back, not coming. */
  const [hasMet, setHasMet] = useState(false);
  const lastHandledRef = useRef<unknown>(null);

  // Every new socket sends session_start again, and gets an answer to it: the
  // greeting, or an empty result once it was said.
  useEffect(() => {
    if (!connected) setHasGreeted(false);
  }, [connected]);

  useEffect(() => {
    if (!message || message === lastHandledRef.current) return;
    lastHandledRef.current = message;
    const { type } = message as { type?: unknown };
    if (connected && typeof type === 'string' && ARRIVAL_TYPES.has(type)) {
      setHasGreeted(true);
      setHasMet(true);
    }
  }, [message, connected]);

  const isArriving = connected && !hasGreeted && !isAiSpeaking;
  const isWaiting =
    connected && !isAiSpeaking && (isAwaitingReply || isRecruiterThinking);
  const delay = useDelay(isArriving ? 'arrival' : isWaiting ? 'reply' : null);
  // A greeting that never comes must not keep the microphone closed.
  const hasArrived = hasGreeted || (isArriving && delay === 'stuck');

  const pickTurn = (): InterviewTurn => {
    const coming = hasMet ? 'reconnecting' : 'arriving';
    if (!connected) return coming;
    if (isAiSpeaking) return 'recruiter';
    if (isArriving) {
      if (delay === 'late') return 'arrivingLate';
      return delay === 'stuck' ? 'arrivingStuck' : coming;
    }
    if (isWaiting && delay !== 'none') return delay;
    return isRecruiterThinking ? 'preparing' : 'candidate';
  };

  return { turn: pickTurn(), hasArrived };
}
