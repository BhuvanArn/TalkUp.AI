import { INTERVIEW_DURATION_SECONDS } from '@/config/interview-phases';
import { useEffect, useState } from 'react';

function secondsLeft(startedAt: number | null): number {
  if (startedAt === null) return INTERVIEW_DURATION_SECONDS;
  const elapsed = Math.floor((Date.now() - startedAt) / 1000);
  return Math.max(0, INTERVIEW_DURATION_SECONDS - elapsed);
}

/**
 * Seconds left in the interview, from the moment the call went live. Read from
 * the clock rather than counted, so a reload or a throttled tab stays right.
 */
export function useTimeLeft(startedAt: number | null): number {
  const [left, setLeft] = useState(() => secondsLeft(startedAt));

  useEffect(() => {
    setLeft(secondsLeft(startedAt));
    if (startedAt === null) return;
    const id = window.setInterval(() => setLeft(secondsLeft(startedAt)), 500);
    return () => window.clearInterval(id);
  }, [startedAt]);

  return left;
}
