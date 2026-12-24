import { PATH_WRITING_MAX_SECONDS, SOON_SECONDS } from '@/config/analysis-wait';
import { useEffect, useState } from 'react';

/** What to say about a wait: the seconds left, to the nearest ten above, then
 * `soon`, then `late`. Never a percentage: nothing measures the progress. */
export type WaitStage = number | 'soon' | 'late';

export const waitStage = (
  elapsedSeconds: number,
  estimateSeconds: number,
): WaitStage => {
  const left = estimateSeconds - Math.max(0, elapsedSeconds);
  if (left > 0) return Math.ceil(left / 10) * 10;
  return left > -SOON_SECONDS ? 'soon' : 'late';
};

/**
 * When the path being written was started, as the server says. The start of the
 * page's own request stands for it when the server has not said it, or gives a
 * time after that request (it started because of it, or the device's clock is
 * behind) or too old to be true (the clock is ahead).
 */
export const pathWritingSince = (
  startedAt: string | null | undefined,
  requestedAt: number,
): number => {
  const started = Date.parse(startedAt ?? '');
  const age = requestedAt - started;
  return age >= 0 && age < PATH_WRITING_MAX_SECONDS * 1000
    ? started
    : requestedAt;
};

/** The stage of a wait that began at `since` (ms), null when there is none. */
export const useWaitStage = (
  since: number | null,
  estimateSeconds: number,
): WaitStage | null => {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (since === null) return;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [since]);

  return since === null
    ? null
    : waitStage((now - since) / 1000, estimateSeconds);
};
