import { useCallback, useEffect, useRef, useState } from 'react';

export interface UseTurnResumeProps {
  /** Latest message from the core, as useSimulationWebSocket parses it. */
  message: unknown;
  interviewID?: string | null;
  /** False while the socket is down: the turns in progress are lost with it. */
  connected: boolean;
  /** Sends a `turn_cancel` for this turn. */
  sendCancel: (turnId: string) => void;
}

export interface UseTurnResumeReturn {
  /** An answer left and its reply has neither started nor failed. */
  isAwaitingReply: boolean;
  /** The candidate is speaking an answer that has not left yet. */
  isAnswering: boolean;
  /** The candidate went on speaking: the reply they took back is not awaited. */
  isResuming: boolean;
  /** An utterance left as this turn. */
  onUtteranceSent: (turnId: string) => void;
  /** The candidate speaks: a reply not heard yet is cancelled. */
  onSpeechConfirmed: () => void;
  /** After a cancel, the end of the answer is sent however short it is. */
  keepShortUtterance: () => boolean;
}

/** What the core relays from the STS: its type and the turn it answers. */
function turnOf(message: unknown): { type: string; turnId: string | null } {
  if (!message || typeof message !== 'object') {
    return { type: '', turnId: null };
  }
  const packet = message as { type?: unknown; data?: unknown };
  const type = typeof packet.type === 'string' ? packet.type : '';
  if (typeof packet.data !== 'string') return { type, turnId: null };
  try {
    const inner = JSON.parse(packet.data) as { turn_id?: unknown };
    return {
      type,
      turnId: typeof inner.turn_id === 'string' ? inner.turn_id : null,
    };
  } catch {
    return { type, turnId: null };
  }
}

/**
 * A candidate who pauses mid-answer and goes on (#321).
 *
 * Each answer leaves as a turn. While no sentence of its reply has come, the
 * candidate speaking again cancels it: the STS keeps its text and answers it
 * with the rest of the answer, as one turn. The STS decides whether the
 * cancel came in time; a reply that starts anyway is heard whole.
 *
 * A reply that starts while a later answer is already sent would be followed
 * by a second one: that later answer is cancelled too, and its text opens the
 * candidate's next answer.
 */
export function useTurnResume({
  message,
  interviewID = null,
  connected,
  sendCancel,
}: UseTurnResumeProps): UseTurnResumeReturn {
  const [isResuming, setIsResuming] = useState(false);
  const [isAwaitingReply, setIsAwaitingReply] = useState(false);
  const [isAnswering, setIsAnswering] = useState(false);
  /** Turns sent whose reply has neither started nor ended, oldest first. */
  const awaitingRef = useRef<string[]>([]);
  const keepShortRef = useRef(false);
  const lastHandledRef = useRef<unknown>(null);
  const sendCancelRef = useRef(sendCancel);
  sendCancelRef.current = sendCancel;

  const setAwaiting = useCallback((turnIds: string[]) => {
    awaitingRef.current = turnIds;
    setIsAwaitingReply(turnIds.length > 0);
  }, []);

  const reset = useCallback(() => {
    setAwaiting([]);
    keepShortRef.current = false;
    setIsResuming(false);
    setIsAnswering(false);
  }, [setAwaiting]);

  useEffect(() => {
    reset();
  }, [interviewID, reset]);

  useEffect(() => {
    if (!connected) reset();
  }, [connected, reset]);

  const onUtteranceSent = useCallback(
    (turnId: string) => {
      setAwaiting([...awaitingRef.current, turnId]);
      keepShortRef.current = false;
      setIsResuming(false);
      setIsAnswering(false);
    },
    [setAwaiting],
  );

  const onSpeechConfirmed = useCallback(() => {
    setIsAnswering(true);
    const awaiting = awaitingRef.current;
    if (awaiting.length === 0) return;
    setAwaiting([]);
    for (const turnId of awaiting) sendCancelRef.current(turnId);
    keepShortRef.current = true;
    setIsResuming(true);
  }, [setAwaiting]);

  const keepShortUtterance = useCallback(() => keepShortRef.current, []);

  useEffect(() => {
    if (!message || message === lastHandledRef.current) return;
    lastHandledRef.current = message;
    const { type, turnId } = turnOf(message);

    if (type === 'sts_chunk') {
      // The recruiter speaks: any other answer still waiting would get a second reply.
      const later = awaitingRef.current.filter((id) => id !== turnId);
      setAwaiting([]);
      for (const id of later) sendCancelRef.current(id);
      keepShortRef.current = false;
      setIsResuming(false);
      setIsAnswering(false);
      return;
    }

    if (type === 'sts_result' || type === 'error') {
      if (turnId) {
        setAwaiting(awaitingRef.current.filter((id) => id !== turnId));
      } else if (type === 'error') {
        // An error of the core names no turn: it ends the oldest one.
        setAwaiting(awaitingRef.current.slice(1));
      }
    }
  }, [message, setAwaiting]);

  return {
    isAwaitingReply,
    isAnswering,
    isResuming,
    onUtteranceSent,
    onSpeechConfirmed,
    keepShortUtterance,
  };
}
