import { changeLanguage } from '@/i18n';
import type { AxiosRequestConfig } from 'axios';
import i18next from 'i18next';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import axiosInstance, { refreshSession } from './axiosInstance';

/**
 * Drives the real interceptor with only the transport (adapter) swapped, so the
 * refresh-then-redirect chain is exercised rather than mocked away.
 */
const setLocation = (pathname: string) => {
  const assigned: string[] = [];
  Object.defineProperty(window, 'location', {
    configurable: true,
    value: {
      pathname,
      get href() {
        return `http://localhost${pathname}`;
      },
      set href(value: string) {
        assigned.push(value);
      },
    },
  });
  return assigned;
};

const unauthorized = (config: AxiosRequestConfig) =>
  Promise.reject(
    Object.assign(new Error('401'), {
      isAxiosError: true,
      config,
      response: { status: 401, data: {}, headers: {}, config },
    }),
  );

describe('axiosInstance 401 handling', () => {
  const originalLocation = window.location;

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: originalLocation,
    });
  });

  it('escalates a 401 to refresh and redirects to /login on an unknown path', async () => {
    const assigned = setLocation('/some-404-url');
    const requested: string[] = [];
    axiosInstance.defaults.adapter = (config) => {
      requested.push(config.url ?? '');
      return unauthorized(config);
    };

    await expect(axiosInstance.get('/v1/api/auth/status')).rejects.toThrow();

    expect(requested).toContain('/v1/api/auth/status');
    expect(requested.some((u) => u.includes('/refresh'))).toBe(true);
    expect(assigned).toEqual(['/login']);
  });

  it.each(['/about', '/privacy', '/shared-note'])(
    'refreshes but does not redirect a logged-out visitor on %s',
    async (pathname) => {
      const assigned = setLocation(pathname);
      axiosInstance.defaults.adapter = (config) => unauthorized(config);

      await expect(axiosInstance.get('/v1/api/auth/status')).rejects.toThrow();

      expect(assigned).toEqual([]);
    },
  );

  it('treats a 401 as anonymous when anonymousAllowed is set: no refresh, no redirect', async () => {
    const assigned = setLocation('/some-404-url');
    const requested: string[] = [];
    axiosInstance.defaults.adapter = (config) => {
      requested.push(config.url ?? '');
      return unauthorized(config);
    };

    await expect(
      axiosInstance.get('/v1/api/auth/status', { anonymousAllowed: true }),
    ).rejects.toThrow();

    expect(requested).toEqual(['/v1/api/auth/status']);
    expect(requested.some((u) => u.includes('/refresh'))).toBe(false);
    expect(assigned).toEqual([]);
  });

  it('runs one refresh for parallel 401s and for refreshSession, then retries each request once', async () => {
    setLocation('/applications');
    const requested: string[] = [];
    let release: () => void = () => {};
    const refreshed = new Promise<void>((resolve) => {
      release = resolve;
    });
    axiosInstance.defaults.adapter = async (config) => {
      const url = config.url ?? '';
      requested.push(url);
      if (url.includes('/refresh')) {
        await refreshed;
        return { data: {}, status: 200, statusText: 'OK', headers: {}, config };
      }
      // Each request fails once, then succeeds on its retry.
      if (requested.filter((u) => u === url).length === 1) {
        return unauthorized(config);
      }
      return { data: url, status: 200, statusText: 'OK', headers: {}, config };
    };

    const a = axiosInstance.get('/v1/api/a');
    const b = axiosInstance.get('/v1/api/b');
    const fromFetch = refreshSession();
    await new Promise((r) => setTimeout(r, 0));
    release();

    await expect(fromFetch).resolves.toBeUndefined();
    expect((await a).data).toBe('/v1/api/a');
    expect((await b).data).toBe('/v1/api/b');
    expect(requested.filter((u) => u.includes('/refresh'))).toHaveLength(1);
  });

  it('refreshSession rejects and redirects when the refresh fails', async () => {
    const assigned = setLocation('/applications');
    axiosInstance.defaults.adapter = (config) => unauthorized(config);

    await expect(refreshSession()).rejects.toThrow();
    expect(assigned).toEqual(['/login']);
    // The failed refresh is not kept: the next call tries again.
    await expect(refreshSession()).rejects.toThrow();
  });
});

describe('axiosInstance language', () => {
  afterEach(async () => {
    await i18next.changeLanguage('en');
    localStorage.clear();
  });

  it('sends the interface language, and follows a switch', async () => {
    const sent: unknown[] = [];
    axiosInstance.defaults.adapter = (config) => {
      sent.push(config.headers.get('Accept-Language'));
      return Promise.resolve({
        data: {},
        status: 200,
        statusText: 'OK',
        headers: {},
        config,
      });
    };

    await axiosInstance.get('/v1/api/applications');
    await changeLanguage('fr');
    await axiosInstance.get('/v1/api/applications');

    expect(sent).toEqual(['en', 'fr']);
  });
});
