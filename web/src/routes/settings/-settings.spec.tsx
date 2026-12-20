import { describe, expect, it, vi } from 'vitest';

import { Route as SettingsSplat } from './$';
import { Route as SettingsIndex } from './index';

const { guardedPaths } = vi.hoisted(() => ({ guardedPaths: [] as string[] }));

vi.mock('@/utils/auth.guards', () => ({
  createAuthGuard: (path: string) => async () => {
    guardedPaths.push(path);
  },
}));

// The account settings live on /profile: the old /settings pages redirect,
// after the auth guard like every other signed-in route.
const redirectOf = async (beforeLoad: unknown) => {
  try {
    await (beforeLoad as () => Promise<void>)();
  } catch (thrown) {
    return thrown as { options: { to: string } };
  }
  throw new Error('beforeLoad did not redirect');
};

describe('/settings routes', () => {
  it.each([
    ['/settings/', SettingsIndex],
    ['/settings/$', SettingsSplat],
  ])('%s redirects to /profile behind the auth guard', async (path, route) => {
    const redirect = await redirectOf(route.options.beforeLoad);

    expect(redirect.options.to).toBe('/profile');
    expect(guardedPaths).toContain(path);
  });
});
