import { describe, expect, it } from 'vitest';

import { Route as SettingsSplat } from './$';
import { Route as SettingsIndex } from './index';

// The account settings live on /profile: the old /settings pages redirect.
const redirectOf = (beforeLoad: unknown) => {
  try {
    (beforeLoad as () => void)();
  } catch (thrown) {
    return thrown as { options: { to: string } };
  }
  throw new Error('beforeLoad did not redirect');
};

describe('/settings routes', () => {
  it.each([
    ['/settings', SettingsIndex],
    ['/settings/*', SettingsSplat],
  ])('%s redirects to /profile', (_, route) => {
    expect(redirectOf(route.options.beforeLoad).options.to).toBe('/profile');
  });
});
