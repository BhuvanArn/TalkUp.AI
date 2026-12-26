import type { RouterState } from '@tanstack/react-router';

/**
 * True when the router matched no page. An unknown URL is flagged on the root
 * match, a `notFound()` thrown by a route on that route's match.
 */
export const isNotFound = (state: Pick<RouterState, 'matches'>): boolean =>
  state.matches.some((m) => m.status === 'notFound' || m.globalNotFound);
