import {
  SIMULATION_ERROR_KEYS,
  describeSocketPacket,
} from '@/utils/simulation/simulation-errors';
import { useEffect, useRef, useState } from 'react';

/** Who has the floor, and what is being waited for when nobody does. */
export type InterviewTurn =
  | 'arriving'
  | 'arrivingLate'
  | 'arrivingStuck'
  | 'recruiter'
  | 'farewell'
  | 'candidate'
  | 'repeat'
  | 'preparing'
  | 'late'
  | 'stuck'
  | 'reconnecting'
  | 'reconnectingLate'
  | 'disconnected'
  | 'unreachable';

/**
 * The call's socket: no call yet, opening, open, lost with retries going on,
 * or closed by the server. After that, only the candidate, or the network
 * coming back, opens it again.
 */
export type CallConnection =
  | 'idle'
  | 'opening'
  | 'open'
  | 'retrying'
  | 'closed';

/**
 * A wait longer than this is said. A first choice, to adjust on the reply
 * times of the production.
 */
export const LATE_AFTER_MS = 10_000;
/** After this long, the candidate is told what they can do about it. */
export const STUCK_AFTER_MS = 40_000;

/** `failed`: the service said that no greeting will come. */
type Arrival = 'waiting' | 'failed' | 'arrived';

/** What a message says of the recruiter's arrival, null for nothing. */
function arrivalFrom(message: unknown, hasStarted: boolean): Arrival | null {
  const { type } = message as { type?: unknown };
  if (type === 'sts_chunk' || type === 'sts_result') return 'arrived';
  if (type !== 'error') return null;
  // Under way, the interview goes on without an answer to session_start. New,
  // it only starts if the STS says that the candidate can speak all the same.
  return hasStarted ||
    describeSocketPacket(message) === SIMULATION_ERROR_KEYS.greetingFailed
    ? 'arrived'
    : 'failed';
}

type Delay = 'none' | 'late' | 'stuck';

/** How long the current wait has lasted, from the moment it began. */
function useDelay(waitingFor: string | null): Delay {
  const [state, setState] = useState<{ of: string | null; delay: Delay }>({
    of: null,
    delay: 'none',
  });

  useEffect(() => {
    const say = (delay: Delay) => setState({ of: waitingFor, delay });
    say('none');
    if (!waitingFor) return;
    const late = window.setTimeout(() => say('late'), LATE_AFTER_MS);
    const stuck = window.setTimeout(() => say('stuck'), STUCK_AFTER_MS);
    return () => {
      window.clearTimeout(late);
      window.clearTimeout(stuck);
    };
  }, [waitingFor]);

  // The delay of another wait says nothing of this one, not even for a render.
  return state.of === waitingFor ? state.delay : 'none';
}

export interface UseInterviewTurnProps {
  /** Latest message from the core, as useSimulationWebSocket parses it. */
  message: unknown;
  /** The socket of the live call. */
  connection: CallConnection;
  /** The recruiter came once already, maybe before a page reload. */
  hasStarted: boolean;
  isAiSpeaking: boolean;
  /** What the recruiter says is their goodbye: no turn follows. */
  isFarewell: boolean;
  /** An answer left and its reply has neither started nor failed. */
  isAwaitingReply: boolean;
  /** The candidate is speaking an answer that has not left yet. */
  isAnswering: boolean;
  /** The answer was heard: the recruiter works on the reply. */
  isRecruiterThinking: boolean;
}

export interface UseInterviewTurnReturn {
  turn: InterviewTurn;
  /**
   * The recruiter came on this connection, or their greeting was lost but the
   * interview can go on. The time left runs from the first time.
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
  hasStarted,
  isAiSpeaking,
  isFarewell,
  isAwaitingReply,
  isAnswering,
  isRecruiterThinking,
}: UseInterviewTurnProps): UseInterviewTurnReturn {
  const connected = connection === 'open';
  const [arrival, setArrival] = useState<Arrival>('waiting');
  const hasArrived = arrival === 'arrived';
  /** The connection fell with the answer half spoken, or with its reply. */
  const [isAnswerLost, setIsAnswerLost] = useState(false);
  const lastHandledRef = useRef<unknown>(null);

  // Every new socket sends session_start again, and gets an answer to it: the
  // greeting, or an empty result once it was said.
  useEffect(() => {
    if (connected) return;
    setArrival('waiting');
    // Read as the connection falls, before the other hooks forget the answer.
    if (isAnswering || isAwaitingReply || isRecruiterThinking) {
      setIsAnswerLost(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [connected]);

  // Another answer left, or the recruiter speaks: the interview goes on.
  useEffect(() => {
    if (connected && (isAwaitingReply || isAiSpeaking)) setIsAnswerLost(false);
  }, [connected, isAwaitingReply, isAiSpeaking]);

  useEffect(() => {
    if (!message || message === lastHandledRef.current) return;
    lastHandledRef.current = message;
    if (!connected) return;
    const next = arrivalFrom(message, hasStarted);
    if (next) setArrival((prev) => (prev === 'arrived' ? prev : next));
  }, [message, connected, hasStarted]);

  const isArriving = connected && !hasArrived && !isAiSpeaking;
  const isWaiting =
    connected && !isAiSpeaking && (isAwaitingReply || isRecruiterThinking);
  const waitingFor =
    connection === 'opening' || connection === 'retrying'
      ? connection
      : isArriving
        ? 'arrival'
        : isWaiting
          ? 'reply'
          : null;
  const delay = useDelay(waitingFor);

  const pickTurn = (): InterviewTurn => {
    // Even with the connection lost: there is nothing left to go back to.
    if (isAiSpeaking && isFarewell) return 'farewell';
    // Before the greeting, there is no answer to say that it is kept.
    const lost = hasStarted ? 'disconnected' : 'unreachable';
    if (connection === 'closed') return lost;
    // An attempt can hang, with no error: the button has to come back.
    if (connection === 'opening' && delay !== 'none') return lost;
    if (connection === 'retrying') {
      return delay === 'none' ? 'reconnecting' : lost;
    }
    const coming = hasStarted ? 'reconnecting' : 'arriving';
    if (!connected) return coming;
    if (isAiSpeaking) return 'recruiter';
    if (isArriving) {
      if (hasStarted) return delay === 'none' ? coming : 'reconnectingLate';
      if (arrival === 'failed' || delay === 'stuck') return 'arrivingStuck';
      return delay === 'late' ? 'arrivingLate' : coming;
    }
    // From the moment the answer left, not once it is transcribed: "your turn"
    // over an answer already given reads as "we did not hear you".
    if (isWaiting) return delay === 'none' ? 'preparing' : delay;
    return isAnswerLost ? 'repeat' : 'candidate';
  };

  return {
    turn: pickTurn(),
    hasArrived,
    isFloorOpen: connected && hasArrived && !isAiSpeaking,
  };
}
