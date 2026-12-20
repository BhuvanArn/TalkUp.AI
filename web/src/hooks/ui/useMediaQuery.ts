import { useCallback, useSyncExternalStore } from 'react';

/** Phones (below Tailwind `md`): bottom tab bar, status tabs (backlog M1). */
export const PHONE_QUERY = '(width < 48rem)';

export const hasMatchMedia = () =>
  typeof window !== 'undefined' && typeof window.matchMedia === 'function';

/**
 * Whether a media query matches right now, for a one-off read such as a lazy
 * initial state. Without `matchMedia` it returns `fallback`.
 */
export const matchesMedia = (query: string, fallback = false): boolean =>
  hasMatchMedia() ? window.matchMedia(query).matches : fallback;

/**
 * Whether a media query matches, kept in sync as the viewport changes.
 * Without `matchMedia` (tests, old browsers) it returns `fallback`.
 */
export const useMediaQuery = (query: string, fallback = false): boolean => {
  // Stable per query, so the listener is not re-added at every render.
  const subscribe = useCallback(
    (onChange: () => void) => {
      if (!hasMatchMedia()) return () => {};
      const mql = window.matchMedia(query);
      mql.addEventListener('change', onChange);
      return () => mql.removeEventListener('change', onChange);
    },
    [query],
  );
  return useSyncExternalStore(
    subscribe,
    () => matchesMedia(query, fallback),
    () => fallback,
  );
};
