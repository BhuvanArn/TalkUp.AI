/**
 * Cache entry shared by `useAuthStatus` (rendering) and the route guards
 * (`utils/auth.guards.ts`). One key, so a status fetched by either serves both.
 */
export const AUTH_STATUS_QUERY_KEY = ['auth', 'status'] as const;

export const AUTH_STATUS_STALE_TIME = 60 * 1000;
