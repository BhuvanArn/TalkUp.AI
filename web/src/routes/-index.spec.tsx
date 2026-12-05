import { APP_HOME } from '@/config/routes.config';
import { ThemeProvider } from '@/contexts/ThemeContext';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  Outlet,
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from '@tanstack/react-router';
import { render, screen, waitFor } from '@testing-library/react';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { Route } from './index';

// The router plugin code-splits this route in tests too, so the component is a
// lazy wrapper that suspends until its chunk is loaded.
const Landing = Route.options.component!;

beforeAll(() => Landing.preload?.());

const axiosGet = vi.hoisted(() => vi.fn());

vi.mock('@/services/axiosInstance', () => ({
  default: { get: axiosGet },
}));

const authStatusCall = (call: unknown[]) =>
  String(call[0]).includes('/auth/status');

const hangOnAuthStatus = () => {
  axiosGet.mockImplementation((url: string) => {
    if (String(url).includes('/auth/status')) {
      return new Promise(() => {});
    }
    return Promise.resolve({ data: { totalAccounts: 0 } });
  });
};

const renderLanding = async () => {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const rootRoute = createRootRoute({
    component: () => <Outlet />,
  });
  const indexRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/',
    component: Landing,
  });
  const appHomeRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: APP_HOME,
    component: () => <h1>Applications</h1>,
  });
  const router = createRouter({
    routeTree: rootRoute.addChildren([indexRoute, appHomeRoute]),
    history: createMemoryHistory({ initialEntries: ['/'] }),
  });
  await router.load();
  render(
    <QueryClientProvider client={queryClient}>
      <ThemeProvider>
        <RouterProvider router={router} />
      </ThemeProvider>
    </QueryClientProvider>,
  );
  return { queryClient, router };
};

describe('Landing route', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    hangOnAuthStatus();
  });

  it('does not block on an auth guard', () => {
    expect(Route.options.beforeLoad).toBeUndefined();
  });

  it('renders the landing while auth status is still pending', async () => {
    const { queryClient, router } = await renderLanding();

    expect(
      await screen.findByRole('navigation', { name: 'Main' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1 })).toBeInTheDocument();
    expect(
      screen.getAllByRole('link', { name: 'Analyze my CV and an offer' })
        .length,
    ).toBeGreaterThan(0);
    expect(
      screen.getAllByRole('link', { name: 'Log in' }).length,
    ).toBeGreaterThan(0);

    await waitFor(() => {
      expect(queryClient.getQueryState(['auth', 'status'])?.fetchStatus).toBe(
        'fetching',
      );
    });
    expect(axiosGet.mock.calls.filter(authStatusCall)).toHaveLength(1);
    expect(router.state.location.pathname).toBe('/');
  });

  it('redirects a signed-in user to the app home', async () => {
    axiosGet.mockImplementation((url: string) => {
      if (String(url).includes('/auth/status')) {
        return Promise.resolve({
          data: { authenticated: true, role: 'user', organizationId: 'o1' },
        });
      }
      return Promise.resolve({ data: { totalAccounts: 0 } });
    });

    const { router } = await renderLanding();

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Applications' }),
    ).toBeInTheDocument();
    expect(router.state.location.pathname).toBe(APP_HOME);
    expect(
      screen.queryByRole('link', { name: 'Analyze my CV and an offer' }),
    ).not.toBeInTheDocument();
    expect(axiosGet.mock.calls.filter(authStatusCall)).toHaveLength(1);
  });

  it('leaves the landing visible when auth status errors', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    axiosGet.mockImplementation((url: string) => {
      if (String(url).includes('/auth/status')) {
        return Promise.reject(new Error('network'));
      }
      return Promise.resolve({ data: { totalAccounts: 0 } });
    });

    const { queryClient, router } = await renderLanding();

    await waitFor(() => {
      expect(queryClient.getQueryData(['auth', 'status'])).toEqual({
        isAuthenticated: false,
        role: null,
        organizationId: null,
      });
    });
    expect(
      screen.getByRole('navigation', { name: 'Main' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1 })).toBeInTheDocument();
    expect(
      screen.getAllByRole('link', { name: 'Analyze my CV and an offer' })
        .length,
    ).toBeGreaterThan(0);
    expect(router.state.location.pathname).toBe('/');
    expect(
      screen.queryByRole('heading', { name: 'Applications' }),
    ).not.toBeInTheDocument();
    spy.mockRestore();
  });
});
