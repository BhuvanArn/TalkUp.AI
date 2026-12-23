import { getLanguage } from '@/i18n';
import axios, { AxiosError, InternalAxiosRequestConfig } from 'axios';

import { API_BASE_URL } from '../config/env';
import { API_ROUTES } from './api';

declare module 'axios' {
  export interface AxiosRequestConfig {
    /** Treat a 401 as a valid "anonymous" answer: no refresh, no /login redirect. */
    anonymousAllowed?: boolean;
  }
}

/**
 * API client: httpOnly auth cookies require withCredentials.
 *
 * On 401: one in-flight POST /auth/refresh; other failing requests queue and retry after.
 * Without this, parallel 401s would race refresh rotation and log users out.
 * /auth/refresh is allowlisted so a failed refresh does not recurse. /auth/status is not
 * allowlisted: a 401 there still attempts refresh once (session may be recoverable).
 * If refresh fails, we redirect to /login except on public auth routes (avoids reload loops).
 *
 * Per-request `anonymousAllowed: true` opts a single call out of that escalation, for
 * callers that render for anonymous visitors and read 401 as "not logged in" rather than
 * "session expired". Needed because the redirect allowlist above is keyed on pathname, and
 * a 404 URL is unknowable ahead of time — see the not-found branch in `__root.tsx`.
 */
const axiosInstance = axios.create({
  baseURL: API_BASE_URL, // Dynamically determined API base URL
  withCredentials: true, // Send cookies with requests
});

// Set default headers
axiosInstance.defaults.headers.common['Content-Type'] = 'application/json';
axiosInstance.defaults.headers.common['Accept'] = 'application/json';

// The interface language, read on every request so a switch applies at once:
// the server writes the code emails and new roadmaps in it.
axiosInstance.interceptors.request.use((config) => {
  config.headers.set('Accept-Language', getLanguage());
  return config;
});

/** Endpoints where 401 must not trigger POST /auth/refresh (refresh itself must not recurse). */
const PUBLIC_AUTH_ENDPOINTS = [
  '/auth/login',
  '/auth/register',
  '/auth/verify-email',
  '/auth/resend-otp',
  '/auth/password-reset-request',
  '/auth/password-reset-verify',
  '/auth/password-update',
  '/auth/refresh',
];

/** Routes where failed refresh must not assign `/login` (public routes — landing + auth pages). */
const NO_LOGIN_REDIRECT_AFTER_REFRESH_FAIL = new Set([
  '/',
  // Public pages: the root shell checks auth status there for logged-out visitors.
  '/about',
  '/privacy',
  '/login',
  '/register',
  '/register-organization',
  '/organization-created',
  '/verify-email',
  '/forgot-password',
  '/reset-password',
  // A note read through its link, often by someone without an account.
  '/shared-note',
]);

// The refresh in flight, shared by every caller: two refreshes in parallel would
// race the rotation of the refresh token and log the user out.
let refreshInFlight: Promise<void> | null = null;

/**
 * Refreshes the session once for everyone who needs it: every caller during a
 * refresh waits for the same request. Exported for the requests that do not go
 * through axios (Tali's stream reads its answer with `fetch`). When the refresh
 * fails, it sends the user to /login, except on public pages, and rejects.
 */
export function refreshSession(): Promise<void> {
  if (!refreshInFlight) {
    refreshInFlight = axiosInstance
      .post(`${API_ROUTES.auth}/refresh`)
      .then(() => undefined)
      .catch((refreshError: unknown) => {
        if (
          !NO_LOGIN_REDIRECT_AFTER_REFRESH_FAIL.has(window.location.pathname)
        ) {
          window.location.href = '/login';
        }
        throw refreshError;
      })
      .finally(() => {
        refreshInFlight = null;
      });
  }
  return refreshInFlight;
}

axiosInstance.interceptors.response.use(
  (response) => response,
  async (error: AxiosError) => {
    const originalRequest = error.config as
      | (InternalAxiosRequestConfig & {
          _retry?: boolean;
          anonymousAllowed?: boolean;
        })
      | undefined;
    const requestUrl = originalRequest?.url ?? '';

    const isPublicAuthEndpoint = PUBLIC_AUTH_ENDPOINTS.some((endpoint) =>
      requestUrl.includes(endpoint),
    );

    if (
      error.response?.status !== 401 ||
      isPublicAuthEndpoint ||
      // Caller asked to treat 401 as a valid "you are anonymous" answer.
      originalRequest?.anonymousAllowed ||
      !originalRequest ||
      originalRequest._retry
    ) {
      return Promise.reject(error);
    }

    // One refresh for all the requests that failed meanwhile, then one retry
    // each (_retry avoids refresh loops).
    originalRequest._retry = true;
    await refreshSession();
    return axiosInstance(originalRequest);
  },
);

export default axiosInstance;
