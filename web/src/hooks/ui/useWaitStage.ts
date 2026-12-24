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
 * When the path of an application started being written: at its creation, or
 * when the page was opened for an older one, whose path is written on demand.
 * A device whose clock is behind, or ahead by more than that, counts from the
 * opening too.
 */
export const pathWritingSince = (
  appliedAt: string,
  openedAt: number,
): number => {
  const created = Date.parse(appliedAt);
  const age = openedAt - created;
  return age >= 0 && age < PATH_WRITING_MAX_SECONDS * 1000 ? created : openedAt;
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
