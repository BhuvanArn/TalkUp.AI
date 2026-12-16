import {
  AUTH_STATUS_QUERY_KEY,
  AUTH_STATUS_STALE_TIME,
} from '@/config/auth-status';
import { APP_HOME, getRouteConfig } from '@/config/routes.config';
import axiosInstance from '@/services/axiosInstance';
import { queryClient } from '@/services/query-client';
import { emit as emitAuth } from '@/utils/authEmitter';
import { onlineManager } from '@tanstack/react-query';
import { redirect } from '@tanstack/react-router';
import axios from 'axios';

export interface AuthGuardContext {
  isAuthenticated: boolean;
}

export interface AuthStatus {
  isAuthenticated: boolean;
  role: string | null;
  organizationId: string | null;
}

const ANONYMOUS: AuthStatus = {
  isAuthenticated: false,
  role: null,
  organizationId: null,
};

/**
 * Validates authentication with the backend (HTTP-only cookie) and returns
 * the caller's org role/id (B4). Anonymous → all-null AuthStatus.
 *
 * `anonymousAllowed` keeps a 401 from escalating to a refresh-then-redirect in the
 * axios interceptor. Guards leave it off: they run on known paths, where a bounce to
 * /login is the intended outcome. Callers that merely *render* for anonymous visitors
 * (the 404 page) set it, so a logged-out visitor gets ANONYMOUS instead of /login.
 */
export const checkAuthStatus = async ({
  anonymousAllowed,
}: { anonymousAllowed?: boolean } = {}): Promise<AuthStatus> => {
  try {
    // Omit the config argument entirely when unset so existing callers send an
    // unchanged request (axios turns an explicit `undefined` into `{}`).
    const response = anonymousAllowed
      ? await axiosInstance.get('/v1/api/auth/status', {
          anonymousAllowed: true,
        })
      : await axiosInstance.get('/v1/api/auth/status');

    // Backend returns { authenticated: true } with 200 status when authenticated
    const isAuth = response.data?.authenticated === true;
    try {
      emitAuth(isAuth);
    } catch (error) {
      console.error('Auth emitter failed:', error);
    }

    if (!isAuth) return ANONYMOUS;
    return {
      isAuthenticated: true,
      role: typeof response.data?.role === 'string' ? response.data.role : null,
      organizationId:
        typeof response.data?.organizationId === 'string'
          ? response.data.organizationId
          : null,
    };
  } catch (error) {
    // 401 = anonymous visitor; not an error worth logging.
    const isUnauthorized =
      axios.isAxiosError(error) && error.response?.status === 401;
    if (!isUnauthorized) {
      console.error('Error on auth status check', error);
    }
    try {
      emitAuth(false);
    } catch (emitError) {
      console.error('Auth emitter failed:', emitError);
    }
    return ANONYMOUS;
  }
};

const authStatusQuery = {
  queryKey: AUTH_STATUS_QUERY_KEY,
  queryFn: () => checkAuthStatus(),
  staleTime: AUTH_STATUS_STALE_TIME,
};

/**
 * The status a guard decides on, read from the cache `useAuthStatus` fills.
 *
 * A cached status that lets the visitor through is used as is: a navigation
 * inside the app then waits for no round trip. Once stale it is revalidated in
 * the background; that answer updates the cache but moves no one by itself (a
 * 401 still reaches /login through the axios interceptor).
 *
 * A redirect is never decided on cached data. When the cached status would move
 * the visitor (signed out on a protected route, signed in on /login, a role that
 * does not match), the server is asked first: the session may have started in
 * another tab, or the role changed. Without a cached status, the request is the
 * same one the root layout's query may already have in flight, not a second one.
 *
 * Login, email verification and logout clear the cache, so a previous session's
 * status never survives a sign-in in this tab. A sign-in, sign-out or account
 * switch in another tab is only seen here once the status goes stale (60 s);
 * until then this tab may open the previous account's pages and show what it
 * had cached for them, until a refetch is refused (401 → refresh → /login, or
 * 403). Before guards read this cache, the same stale status already drove what
 * those pages rendered (`useAuthStatus`).
 *
 * Two cases fall back to a direct `checkAuthStatus()`, which answers whatever
 * happens, as guards did before: offline, where React Query would pause the
 * request and hold the navigation until the network returns; and a
 * `queryClient.clear()` (login, logout) cancelling the request mid-flight, which
 * would otherwise make the guard throw something other than a redirect.
 */
const guardAuthStatus = async (
  letsThrough: (status: AuthStatus) => boolean,
): Promise<AuthStatus> => {
  const cached = queryClient.getQueryData<AuthStatus>(AUTH_STATUS_QUERY_KEY);

  if (cached && letsThrough(cached)) {
    void queryClient.prefetchQuery(authStatusQuery);
    return cached;
  }

  if (!onlineManager.isOnline()) {
    return checkAuthStatus();
  }

  return queryClient
    .fetchQuery({ ...authStatusQuery, staleTime: 0 })
    .catch(() => checkAuthStatus());
};

/**
 * Creates an authentication guard function for a given route path.
 *
 * The returned async function checks if the route requires authentication.
 * If authentication is required, it reads the authentication status (cached, or
 * from the backend; see `guardAuthStatus`).
 * If not authenticated, it redirects to the login page. When the route config
 * lists `roles`, the caller's org role must match one of them (requireRole
 * behavior from the design's B4 plumbing). A mismatch means the caller is
 * already signed in, so they go to the app home rather than the guest landing.
 *
 * @param routePath - The path of the route to guard.
 * @returns An async function that enforces authentication for the specified route.
 * @throws Redirects to the login page if authentication fails, or to the app home on role mismatch.
 */
export const createAuthGuard = (routePath: string) => {
  return async () => {
    const config = getRouteConfig(routePath);

    if (!config?.requiresAuth) {
      return;
    }

    const hasAllowedRole = (status: AuthStatus) =>
      !config.roles || config.roles.includes(status.role ?? '');
    const status = await guardAuthStatus(
      (cached) => cached.isAuthenticated && hasAllowedRole(cached),
    );

    if (!status.isAuthenticated) {
      throw redirect({
        to: '/login',
        search: {
          redirect: routePath,
        },
      });
    }

    if (!hasAllowedRole(status)) {
      throw redirect({ to: APP_HOME });
    }
  };
};

/**
 * Creates a guard function for public routes such as '/login' and '/register'.
 * If the user is already authenticated, they are redirected to the app home.
 * Otherwise, the route is accessible.
 *
 * The guard does not read `?redirect=`. That param is honored by the login and
 * verify-email flows after a successful sign-in, not by bouncing an existing
 * session off these pages.
 *
 * @param routePath - The path of the route to guard (e.g., '/login', '/register').
 * @returns An asynchronous guard function to be used in route protection.
 *
 * @throws Redirects to the app home if the user is already authenticated.
 */
export const createPublicRouteGuard = (routePath: string) => {
  return async () => {
    if (
      routePath !== '/login' &&
      routePath !== '/register' &&
      routePath !== '/register-organization' &&
      routePath !== '/verify-email'
    ) {
      return;
    }

    const { isAuthenticated } = await guardAuthStatus(
      (cached) => !cached.isAuthenticated,
    );

    if (isAuthenticated) {
      throw redirect({
        to: APP_HOME,
      });
    }
  };
};
