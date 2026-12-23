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
  | 'reconnecting'
  | 'disconnected';

/**
 * The call's socket: not open yet, open, lost with retries going on, or lost
 * for good.
 */
export type CallConnection = 'opening' | 'open' | 'retrying' | 'gone';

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
  /** The socket of the live call. */
  connection: CallConnection;
  isAiSpeaking: boolean;
  /** An answer left and its reply has neither started nor failed. */
  isAwaitingReply: boolean;
  /** The answer was heard: the recruiter works on the reply. */
  isRecruiterThinking: boolean;
}

export interface UseInterviewTurnReturn {
  turn: InterviewTurn;
  /**
   * The recruiter came, or the core said the greeting failed (it gives up on
   * it after two minutes). The interview runs from there.
   */
  hasArrived: boolean;
  /**
   * What the candidate says now is an answer. Before the greeting, it would
   * wait behind it and get a reply of its own.
   */
  isFloorOpen: boolean;
}

/**
 * Whose turn it is (issue 320). The candidate has to know, at any time, whether the
 * app listens to them, and a reply that does not come has to say so long
 * before the core gives up on it (five minutes).
 */
export function useInterviewTurn({
  message,
  connection,
  isAiSpeaking,
  isAwaitingReply,
  isRecruiterThinking,
}: UseInterviewTurnProps): UseInterviewTurnReturn {
  const connected = connection === 'open';
  const [hasArrived, setHasArrived] = useState(false);
  /** Kept across a lost connection: the recruiter is back, not coming. */
  const [hasMet, setHasMet] = useState(false);
  const lastHandledRef = useRef<unknown>(null);

  // Every new socket sends session_start again, and gets an answer to it: the
  // greeting, or an empty result once it was said.
  useEffect(() => {
    if (!connected) setHasArrived(false);
  }, [connected]);

  useEffect(() => {
    if (!message || message === lastHandledRef.current) return;
    lastHandledRef.current = message;
    const { type } = message as { type?: unknown };
    if (connected && typeof type === 'string' && ARRIVAL_TYPES.has(type)) {
      setHasArrived(true);
      setHasMet(true);
    }
  }, [message, connected]);

  const isArriving = connected && !hasArrived && !isAiSpeaking;
  const isWaiting =
    connected && !isAiSpeaking && (isAwaitingReply || isRecruiterThinking);
  const delay = useDelay(isArriving ? 'arrival' : isWaiting ? 'reply' : null);

  const pickTurn = (): InterviewTurn => {
    if (connection === 'gone') return 'disconnected';
    if (connection === 'retrying') return 'reconnecting';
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

  return {
    turn: pickTurn(),
    hasArrived,
    isFloorOpen: connected && hasArrived && !isAiSpeaking,
  };
}
