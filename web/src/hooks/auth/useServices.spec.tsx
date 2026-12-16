import { APP_HOME } from '@/config/routes.config';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook } from '@testing-library/react';
import React from 'react';
import toast from 'react-hot-toast';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  usePostLogin,
  usePostRegister,
  usePostRegisterOrganization,
  usePostVerifyEmail,
} from './useServices';

const { trackEvent, heroVariantData, navigate, postLogin, postRegister } =
  vi.hoisted(() => ({
    trackEvent: vi.fn(),
    heroVariantData: vi.fn(() => ({})),
    navigate: vi.fn(),
    postLogin: vi.fn().mockResolvedValue({}),
    postRegister: vi.fn().mockResolvedValue({}),
  }));

vi.mock('@/utils/analytics', () => ({ trackEvent, heroVariantData }));

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({ login: vi.fn() }),
}));

vi.mock('@tanstack/react-router', () => ({
  useRouter: () => ({ navigate }),
}));

vi.mock('react-hot-toast', () => ({
  default: { success: vi.fn(), error: vi.fn() },
}));

vi.mock('@/services/auth/http', () => ({
  default: vi.fn().mockImplementation(() => ({
    postLogin,
    postRegister,
    postRegisterOrganization: vi.fn().mockResolvedValue({}),
    postVerifyEmail: vi.fn().mockResolvedValue({}),
  })),
}));

const wrapper = ({ children }: { children: React.ReactNode }) =>
  React.createElement(
    QueryClientProvider,
    {
      client: new QueryClient({
        defaultOptions: { mutations: { retry: false } },
      }),
    },
    children,
  );

/** The landing conversion funnel relies on these events (see web/ANALYTICS.md). */
describe('auth mutations analytics', () => {
  beforeEach(() => {
    trackEvent.mockClear();
    navigate.mockClear();
    window.history.replaceState({}, '', '/login');
  });

  it.each([
    [undefined, false],
    ['ORG-123', true],
  ])(
    'tracks signup_completed (organization code: %s)',
    async (organizationCode, withOrganizationCode) => {
      const { result } = renderHook(() => usePostRegister(), { wrapper });
      await act(() =>
        result.current.mutateAsync({
          username: 'lea',
          email: 'lea@example.com',
          password: 'Secret123!',
          organizationCode,
        }),
      );
      expect(trackEvent).toHaveBeenCalledWith('signup_completed', {
        withOrganizationCode,
      });
    },
  );

  it('tags signup_completed with the hero variant the visitor saw', async () => {
    heroVariantData.mockReturnValueOnce({ heroVariant: 'b' });
    const { result } = renderHook(() => usePostRegister(), { wrapper });
    await act(() =>
      result.current.mutateAsync({
        username: 'lea',
        email: 'lea@example.com',
        password: 'Secret123!',
      }),
    );
    expect(trackEvent).toHaveBeenCalledWith('signup_completed', {
      withOrganizationCode: false,
      heroVariant: 'b',
    });
  });

  it('tracks organization_created', async () => {
    const { result } = renderHook(() => usePostRegisterOrganization(), {
      wrapper,
    });
    await act(() =>
      result.current.mutateAsync({
        organizationName: 'Epitech',
        email: 'admin@example.com',
        password: 'Secret123!',
      }),
    );
    expect(trackEvent).toHaveBeenCalledWith('organization_created');
  });

  it.each([
    ['/', 'candidate'],
    ['/organization', 'organization'],
  ])(
    'tracks email_verified (redirect %s -> flow %s)',
    async (redirectTo, flow) => {
      const { result } = renderHook(() => usePostVerifyEmail(), { wrapper });
      await act(() =>
        result.current.mutateAsync({
          email: 'lea@example.com',
          otpCode: '123456',
          redirectTo,
        }),
      );
      expect(trackEvent).toHaveBeenCalledWith('email_verified', { flow });
    },
  );

  it('sends a new account to verify-email aimed at the app home', async () => {
    const { result } = renderHook(() => usePostRegister(), { wrapper });
    await act(() =>
      result.current.mutateAsync({
        username: 'lea',
        email: 'lea@example.com',
        password: 'Secret123!',
      }),
    );
    expect(navigate).toHaveBeenCalledWith({
      to: '/verify-email',
      search: { email: 'lea@example.com', redirect: APP_HOME },
    });
  });

  it('follows the redirect chosen for email verification', async () => {
    const { result } = renderHook(() => usePostVerifyEmail(), { wrapper });
    await act(() =>
      result.current.mutateAsync({
        email: 'lea@example.com',
        otpCode: '123456',
        redirectTo: '/organization',
      }),
    );
    expect(navigate).toHaveBeenCalledWith({ to: '/organization' });
  });

  it('sends a signed-in user to the app home when login has no redirect', async () => {
    const { result } = renderHook(() => usePostLogin(), { wrapper });
    await act(() =>
      result.current.mutateAsync({
        email: 'lea@example.com',
        password: 'Secret123!',
      }),
    );
    expect(navigate).toHaveBeenCalledWith({ to: APP_HOME });
  });

  it('keeps an explicit redirect search param after login', async () => {
    window.history.replaceState({}, '', '/login?redirect=/notes');
    const { result } = renderHook(() => usePostLogin(), { wrapper });
    await act(() =>
      result.current.mutateAsync({
        email: 'lea@example.com',
        password: 'Secret123!',
      }),
    );
    expect(navigate).toHaveBeenCalledWith({ to: '/notes' });
  });

  it('keeps an explicit redirect to the landing after login', async () => {
    window.history.replaceState({}, '', '/login?redirect=/');
    const { result } = renderHook(() => usePostLogin(), { wrapper });
    await act(() =>
      result.current.mutateAsync({
        email: 'lea@example.com',
        password: 'Secret123!',
      }),
    );
    expect(navigate).toHaveBeenCalledWith({ to: '/' });
  });

  it.each(['//evil.example', '/\\evil.example', 'https://evil.example/phish'])(
    'ignores an off-app redirect after login (%s)',
    async (redirect) => {
      window.history.replaceState(
        {},
        '',
        `/login?redirect=${encodeURIComponent(redirect)}`,
      );
      const { result } = renderHook(() => usePostLogin(), { wrapper });
      await act(() =>
        result.current.mutateAsync({
          email: 'lea@example.com',
          password: 'Secret123!',
        }),
      );
      expect(navigate).toHaveBeenCalledWith({ to: APP_HOME });
    },
  );

  it('sends no personal data with the events', async () => {
    const { result } = renderHook(() => usePostRegister(), { wrapper });
    await act(() =>
      result.current.mutateAsync({
        username: 'lea',
        email: 'lea@example.com',
        password: 'Secret123!',
      }),
    );
    expect(JSON.stringify(trackEvent.mock.calls)).not.toMatch(/lea/);
  });
});

/** The login and register forms say what failed and what to do (#282). */
describe('auth mutations errors', () => {
  beforeEach(() => {
    vi.mocked(toast.error).mockClear();
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  it('adds no toast on top of the login form message', async () => {
    postLogin.mockRejectedValueOnce(new Error('Request failed'));
    const { result } = renderHook(() => usePostLogin(), { wrapper });
    await act(async () => {
      await result.current
        .mutateAsync({ email: 'lea@example.com', password: 'x' })
        .catch(() => {});
    });
    expect(toast.error).not.toHaveBeenCalled();
  });

  it('adds no toast on top of the register form message', async () => {
    postRegister.mockRejectedValueOnce(new Error('Request failed'));
    const { result } = renderHook(() => usePostRegister(), { wrapper });
    await act(async () => {
      await result.current
        .mutateAsync({
          username: 'lea',
          email: 'lea@example.com',
          password: 'Secret123!',
        })
        .catch(() => {});
    });
    expect(toast.error).not.toHaveBeenCalled();
  });
});
