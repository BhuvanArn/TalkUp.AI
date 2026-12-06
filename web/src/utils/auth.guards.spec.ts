import { AUTH_STATUS_QUERY_KEY } from '@/config/auth-status';
import { APP_HOME } from '@/config/routes.config';
import { queryClient } from '@/services/query-client';
import { onlineManager } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  type AuthStatus,
  checkAuthStatus,
  createAuthGuard,
  createPublicRouteGuard,
} from './auth.guards';

const axiosGet = vi.hoisted(() => vi.fn());
const getRouteConfigMock = vi.hoisted(() => vi.fn());
const redirectMock = vi.hoisted(() =>
  vi.fn((opts: unknown) => {
    const e = new Error('REDIRECT');
    (e as Error & { opts?: unknown }).opts = opts;
    throw e;
  }),
);
const emitAuthMock = vi.hoisted(() => vi.fn());

vi.mock('@/services/axiosInstance', () => ({
  default: { get: axiosGet },
}));

vi.mock('@/config/routes.config', async () => {
  const actual = await vi.importActual<typeof import('@/config/routes.config')>(
    '@/config/routes.config',
  );
  return {
    ...actual,
    getRouteConfig: getRouteConfigMock,
  };
});

vi.mock('@/utils/authEmitter', () => ({
  emit: emitAuthMock,
}));

vi.mock('@tanstack/react-router', () => ({
  redirect: redirectMock,
}));

describe('auth.guards', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // Guards read the app-wide cache; start every test without a status.
    queryClient.clear();
    axiosGet.mockResolvedValue({ data: { authenticated: true } });
    emitAuthMock.mockImplementation(() => undefined);
  });

  describe('checkAuthStatus anonymousAllowed', () => {
    it('sends an unchanged request when the flag is not set', async () => {
      await checkAuthStatus();
      expect(axiosGet).toHaveBeenCalledWith('/v1/api/auth/status');
    });

    it('opts the request out of refresh escalation when set', async () => {
      await checkAuthStatus({ anonymousAllowed: true });
      expect(axiosGet).toHaveBeenCalledWith('/v1/api/auth/status', {
        anonymousAllowed: true,
      });
    });

    it('never sends the flag for guards, which must keep bouncing to login', async () => {
      getRouteConfigMock.mockReturnValue({ requiresAuth: true });
      // Authed guards redirect by design; the assertion is about the request shape.
      await createAuthGuard('/dashboard')();
      await createPublicRouteGuard('/login')().catch(() => undefined);
      expect(axiosGet).toHaveBeenCalledTimes(2);
      for (const call of axiosGet.mock.calls) {
        expect(call[1]?.anonymousAllowed).toBeUndefined();
      }
    });
  });

  describe('createAuthGuard', () => {
    it('returns when route does not require auth', async () => {
      getRouteConfigMock.mockReturnValue({ requiresAuth: false });
      await expect(createAuthGuard('/any')()).resolves.toBeUndefined();
      expect(axiosGet).not.toHaveBeenCalled();
    });

    it('returns when route config is missing', async () => {
      getRouteConfigMock.mockReturnValue(undefined);
      await expect(createAuthGuard('/any')()).resolves.toBeUndefined();
      expect(axiosGet).not.toHaveBeenCalled();
    });

    it('returns when authenticated', async () => {
      getRouteConfigMock.mockReturnValue({ requiresAuth: true });
      await expect(createAuthGuard('/dashboard')()).resolves.toBeUndefined();
      expect(axiosGet).toHaveBeenCalledWith('/v1/api/auth/status');
      expect(emitAuthMock).toHaveBeenCalledWith(true);
    });

    it('redirects to login when API reports unauthenticated', async () => {
      getRouteConfigMock.mockReturnValue({ requiresAuth: true });
      axiosGet.mockResolvedValue({ data: { authenticated: false } });
      await expect(createAuthGuard('/dashboard')()).rejects.toThrow('REDIRECT');
      expect(redirectMock).toHaveBeenCalledWith({
        to: '/login',
        search: { redirect: '/dashboard' },
      });
    });

    it('redirects to login when auth status request fails', async () => {
      getRouteConfigMock.mockReturnValue({ requiresAuth: true });
      axiosGet.mockRejectedValue(new Error('network'));
      await expect(createAuthGuard('/dashboard')()).rejects.toThrow('REDIRECT');
      expect(emitAuthMock).toHaveBeenCalledWith(false);
    });

    it('redirects when authenticated flag is missing in response', async () => {
      getRouteConfigMock.mockReturnValue({ requiresAuth: true });
      axiosGet.mockResolvedValue({ data: {} });
      await expect(createAuthGuard('/x')()).rejects.toThrow('REDIRECT');
    });

    it('logs when emit fails after successful status check', async () => {
      getRouteConfigMock.mockReturnValue({ requiresAuth: true });
      emitAuthMock.mockImplementationOnce(() => {
        throw new Error('emit fail');
      });
      const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
      axiosGet.mockResolvedValue({ data: { authenticated: true } });
      await expect(createAuthGuard('/dashboard')()).resolves.toBeUndefined();
      expect(spy).toHaveBeenCalled();
      spy.mockRestore();
    });

    it('logs when emit fails after failed status check', async () => {
      getRouteConfigMock.mockReturnValue({ requiresAuth: true });
      axiosGet.mockRejectedValue(new Error('fail'));
      emitAuthMock.mockImplementationOnce(() => {
        throw new Error('emit fail');
      });
      const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
      await expect(createAuthGuard('/dashboard')()).rejects.toThrow('REDIRECT');
      expect(spy).toHaveBeenCalled();
      spy.mockRestore();
    });

    it('does not log on 401 status check (anonymous visitor)', async () => {
      getRouteConfigMock.mockReturnValue({ requiresAuth: true });
      const axiosError = Object.assign(new Error('Request failed'), {
        isAxiosError: true,
        response: { status: 401 },
      });
      axiosGet.mockRejectedValue(axiosError);
      const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
      await expect(createAuthGuard('/dashboard')()).rejects.toThrow('REDIRECT');
      expect(spy).not.toHaveBeenCalled();
      expect(emitAuthMock).toHaveBeenCalledWith(false);
      spy.mockRestore();
    });
  });

  describe('createPublicRouteGuard', () => {
    it('returns early for routes other than login, register, verify-email', async () => {
      await expect(
        createPublicRouteGuard('/forgot-password')(),
      ).resolves.toBeUndefined();
      expect(axiosGet).not.toHaveBeenCalled();
    });

    it('redirects an authenticated visitor of a public auth page to the app home', async () => {
      await expect(createPublicRouteGuard('/login')()).rejects.toThrow(
        'REDIRECT',
      );
      expect(redirectMock).toHaveBeenCalledWith({ to: APP_HOME });
    });

    it('allows register when not authenticated', async () => {
      axiosGet.mockResolvedValue({ data: { authenticated: false } });
      await expect(
        createPublicRouteGuard('/register')(),
      ).resolves.toBeUndefined();
    });

    it('allows verify-email when not authenticated', async () => {
      axiosGet.mockResolvedValue({ data: { authenticated: false } });
      await expect(
        createPublicRouteGuard('/verify-email')(),
      ).resolves.toBeUndefined();
    });

    it('returns early for organization-created (no auth-status call)', async () => {
      // The org-created ack page is reached right after signup while the user
      // is still unauthenticated. It must NOT run an auth-status check: the 401
      // would trip the axios refresh→/login redirect. Kept out of the guard's
      // allow-list on purpose.
      await expect(
        createPublicRouteGuard('/organization-created')(),
      ).resolves.toBeUndefined();
      expect(axiosGet).not.toHaveBeenCalled();
    });
  });

  describe('role-gated guard (B4)', () => {
    it('lets an admin through /organization', async () => {
      getRouteConfigMock.mockReturnValue({
        requiresAuth: true,
        roles: ['admin', 'employee'],
      });
      axiosGet.mockResolvedValue({
        data: { authenticated: true, role: 'admin', organizationId: 'o1' },
      });

      const guard = createAuthGuard('/organization');
      await expect(guard()).resolves.toBeUndefined();
    });

    it('redirects a user-role member away from /organization', async () => {
      getRouteConfigMock.mockReturnValue({
        requiresAuth: true,
        roles: ['admin', 'employee'],
      });
      axiosGet.mockResolvedValue({
        data: { authenticated: true, role: 'user', organizationId: 'o1' },
      });

      const guard = createAuthGuard('/organization');
      await expect(guard()).rejects.toBeDefined();
      expect(redirectMock).toHaveBeenCalledWith({ to: APP_HOME });
    });

    it('still redirects anonymous visitors to login', async () => {
      getRouteConfigMock.mockReturnValue({
        requiresAuth: true,
        roles: ['admin', 'employee'],
      });
      axiosGet.mockRejectedValue({
        isAxiosError: true,
        response: { status: 401 },
      });

      const guard = createAuthGuard('/organization');
      await expect(guard()).rejects.toBeDefined();
      expect(redirectMock).toHaveBeenCalledWith({
        to: '/login',
        search: { redirect: '/organization' },
      });
    });

    it('exposes role fields from checkAuthStatus', async () => {
      axiosGet.mockResolvedValue({
        data: { authenticated: true, role: 'employee', organizationId: 'o1' },
      });

      await expect(checkAuthStatus()).resolves.toEqual({
        isAuthenticated: true,
        role: 'employee',
        organizationId: 'o1',
      });
    });
  });
  describe('cached auth status', () => {
    const SIGNED_IN: AuthStatus = {
      isAuthenticated: true,
      role: null,
      organizationId: null,
    };
    const SIGNED_OUT: AuthStatus = {
      isAuthenticated: false,
      role: null,
      organizationId: null,
    };
    const cache = (status: AuthStatus, updatedAt = Date.now()) =>
      queryClient.setQueryData(AUTH_STATUS_QUERY_KEY, status, { updatedAt });

    it('lets a cached signed-in user through without a request', async () => {
      getRouteConfigMock.mockReturnValue({ requiresAuth: true });
      cache(SIGNED_IN);
      await expect(createAuthGuard('/dashboard')()).resolves.toBeUndefined();
      expect(axiosGet).not.toHaveBeenCalled();
    });

    it('lets a stale signed-in user through at once and revalidates in the background', async () => {
      getRouteConfigMock.mockReturnValue({ requiresAuth: true });
      cache(SIGNED_IN, Date.now() - 10 * 60 * 1000);
      let answer: (value: unknown) => void = () => {};
      axiosGet.mockReturnValue(new Promise((resolve) => (answer = resolve)));

      // Resolves while the revalidation is still pending: the guard did not wait.
      await expect(createAuthGuard('/dashboard')()).resolves.toBeUndefined();
      expect(axiosGet).toHaveBeenCalledTimes(1);

      answer({ data: { authenticated: false } });
      await vi.waitFor(() =>
        expect(queryClient.getQueryData(AUTH_STATUS_QUERY_KEY)).toMatchObject({
          isAuthenticated: false,
        }),
      );
    });

    it('asks the server before sending a cached signed-out visitor to login', async () => {
      getRouteConfigMock.mockReturnValue({ requiresAuth: true });
      cache(SIGNED_OUT);
      // Signed in since, e.g. in another tab.
      axiosGet.mockResolvedValue({ data: { authenticated: true } });
      await expect(createAuthGuard('/dashboard')()).resolves.toBeUndefined();
      expect(axiosGet).toHaveBeenCalledTimes(1);
    });

    it('still redirects when the server confirms the visitor is signed out', async () => {
      getRouteConfigMock.mockReturnValue({ requiresAuth: true });
      cache(SIGNED_OUT);
      axiosGet.mockResolvedValue({ data: { authenticated: false } });
      await expect(createAuthGuard('/dashboard')()).rejects.toThrow('REDIRECT');
      expect(axiosGet).toHaveBeenCalledTimes(1);
      expect(redirectMock).toHaveBeenCalledWith({
        to: '/login',
        search: { redirect: '/dashboard' },
      });
    });

    it('asks the server before bouncing a cached role that does not match', async () => {
      getRouteConfigMock.mockReturnValue({
        requiresAuth: true,
        roles: ['admin'],
      });
      cache({ ...SIGNED_IN, role: 'user' });
      axiosGet.mockResolvedValue({
        data: { authenticated: true, role: 'admin', organizationId: 'o1' },
      });
      await expect(createAuthGuard('/organization')()).resolves.toBeUndefined();
      expect(axiosGet).toHaveBeenCalledTimes(1);
    });

    it('lets a cached signed-out visitor open a public page without a request', async () => {
      cache(SIGNED_OUT);
      await expect(createPublicRouteGuard('/login')()).resolves.toBeUndefined();
      expect(axiosGet).not.toHaveBeenCalled();
    });

    it('asks the server before sending a cached signed-in visitor away from login', async () => {
      cache(SIGNED_IN);
      // The session ended since the status was cached.
      axiosGet.mockResolvedValue({ data: { authenticated: false } });
      await expect(createPublicRouteGuard('/login')()).resolves.toBeUndefined();
      expect(axiosGet).toHaveBeenCalledTimes(1);
      expect(redirectMock).not.toHaveBeenCalled();
    });

    it('shares the request already in flight instead of sending a second one', async () => {
      getRouteConfigMock.mockReturnValue({ requiresAuth: true });
      const inFlight = queryClient.fetchQuery({
        queryKey: AUTH_STATUS_QUERY_KEY,
        queryFn: () => checkAuthStatus(),
      });
      await expect(createAuthGuard('/dashboard')()).resolves.toBeUndefined();
      await inFlight;
      expect(axiosGet).toHaveBeenCalledTimes(1);
    });

    it('lets a cached matching role through a role-gated route without a request', async () => {
      getRouteConfigMock.mockReturnValue({
        requiresAuth: true,
        roles: ['admin'],
      });
      cache({ ...SIGNED_IN, role: 'admin' });
      await expect(createAuthGuard('/organization')()).resolves.toBeUndefined();
      expect(axiosGet).not.toHaveBeenCalled();
    });

    it('lets a stale signed-out visitor open a public page and revalidates in the background', async () => {
      cache(SIGNED_OUT, Date.now() - 10 * 60 * 1000);
      axiosGet.mockReturnValue(new Promise(() => {}));
      await expect(createPublicRouteGuard('/login')()).resolves.toBeUndefined();
      expect(axiosGet).toHaveBeenCalledTimes(1);
    });

    it('asks the server directly when offline instead of waiting for the network', async () => {
      getRouteConfigMock.mockReturnValue({ requiresAuth: true });
      onlineManager.setOnline(false);
      try {
        axiosGet.mockRejectedValue(new Error('offline'));
        // Before the fallback, the paused query never settled and this timed out.
        await expect(createAuthGuard('/dashboard')()).rejects.toThrow(
          'REDIRECT',
        );
        expect(redirectMock).toHaveBeenCalledWith({
          to: '/login',
          search: { redirect: '/dashboard' },
        });
      } finally {
        onlineManager.setOnline(true);
      }
    });

    it('still answers when a cache clear cancels its request mid-flight', async () => {
      getRouteConfigMock.mockReturnValue({ requiresAuth: true });
      axiosGet
        .mockReturnValueOnce(new Promise(() => {}))
        .mockResolvedValue({ data: { authenticated: true } });
      const guard = createAuthGuard('/dashboard')();
      // Login and logout clear the cache, which cancels the query in flight.
      queryClient.clear();
      await expect(guard).resolves.toBeUndefined();
      expect(axiosGet).toHaveBeenCalledTimes(2);
    });

    it('caches what it fetched for the next guard', async () => {
      getRouteConfigMock.mockReturnValue({ requiresAuth: true });
      await createAuthGuard('/dashboard')();
      await createAuthGuard('/other')();
      expect(axiosGet).toHaveBeenCalledTimes(1);
    });
  });
});
