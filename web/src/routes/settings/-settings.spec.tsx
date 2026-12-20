import { afterEach, describe, expect, it, vi } from 'vitest';

import { Route as SettingsSplat } from './$';
import { Route as SettingsIndex } from './index';

const { guard } = vi.hoisted(() => ({
  guard: { paths: [] as string[], error: null as unknown },
}));

vi.mock('@/utils/auth.guards', () => ({
  createAuthGuard: (path: string) => async () => {
    guard.paths.push(path);
    if (guard.error) throw guard.error;
  },
}));

// The account settings live on /profile: the old /settings pages redirect,
// after the auth guard like every other signed-in route.
const redirectOf = async (beforeLoad: unknown) => {
  try {
    await (beforeLoad as () => Promise<void>)();
  } catch (thrown) {
    return thrown as { options: { to: string; replace?: boolean } };
  }
  throw new Error('beforeLoad did not redirect');
};

const routes = [
  ['/settings/', SettingsIndex],
  ['/settings/$', SettingsSplat],
] as const;

describe('/settings routes', () => {
  afterEach(() => {
    guard.error = null;
  });

  it.each(routes)(
    '%s redirects to /profile behind the auth guard',
    async (path, route) => {
      const redirect = await redirectOf(route.options.beforeLoad);

      expect(redirect.options.to).toBe('/profile');
      expect(redirect.options).toMatchObject({ replace: true });
      expect(guard.paths).toContain(path);
    },
  );

  // Signed out: the guard's own redirect (to /login) wins over /profile.
  it.each(routes)('%s lets the auth guard redirect first', async (_, route) => {
    const toLogin = new Error('redirect to /login');
    guard.error = toLogin;

    await expect(
      (route.options.beforeLoad as () => Promise<void>)(),
    ).rejects.toBe(toLogin);
  });
});
