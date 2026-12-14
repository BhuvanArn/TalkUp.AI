import { createAuthGuard } from '@/utils/auth.guards';
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  redirect,
} from '@tanstack/react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { Route as SimulationsRoute } from './simulations';

const { authGuard } = vi.hoisted(() => ({ authGuard: vi.fn() }));

vi.mock('@/utils/auth.guards', () => ({
  createAuthGuard: vi.fn(() => authGuard),
}));

const loadAt = async (url: string) => {
  const rootRoute = createRootRoute();
  const simulations = SimulationsRoute.update({
    id: '/simulations',
    path: '/simulations',
    getParentRoute: () => rootRoute,
  } as any);
  const others = ['/applications', '/login'].map((path) =>
    createRoute({ getParentRoute: () => rootRoute, path }),
  );
  const router = createRouter({
    routeTree: rootRoute.addChildren([simulations, ...others]),
    history: createMemoryHistory({ initialEntries: [url] }),
  });
  await router.load();
  return router;
};

describe('/simulations', () => {
  beforeEach(() => {
    authGuard.mockReset().mockResolvedValue(undefined);
  });

  it.each(['/simulations', '/simulations?personaId=sophie-martin'])(
    'sends %s to the applications list',
    async (url) => {
      const router = await loadAt(url);

      expect(createAuthGuard).toHaveBeenCalledWith('/simulations');
      expect(router.state.location.href).toBe('/applications');
    },
  );

  it('lets the auth guard redirect a signed-out visitor first', async () => {
    authGuard.mockRejectedValue(redirect({ to: '/login' }));

    const router = await loadAt('/simulations');

    expect(router.state.location.pathname).toBe('/login');
  });
});
