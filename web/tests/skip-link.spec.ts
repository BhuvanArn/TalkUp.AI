import { type Page, expect, test } from '@playwright/test';

// #391: the first Tab shows a link over the logo, Enter goes past the menu.
const signIn = async (page: Page) => {
  await page.route('**/v1/api/auth/status', (route) =>
    route.fulfill({
      json: { authenticated: true, role: 'none', organizationId: null },
    }),
  );
  await page.route('**/v1/api/users/me', (route) =>
    route.fulfill({
      json: {
        username: 'qa',
        email: 'qa@talkup.ai',
        firstName: null,
        lastName: null,
        profilePicture: null,
        avatarAccentColor: null,
      },
    }),
  );
  await page.route('**/v1/api/applications', (route) =>
    route.fulfill({ json: [] }),
  );
};

const skipsTheMenu = async (page: Page) => {
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  const url = page.url();
  const link = page.getByRole('link', { name: 'Skip to content' });
  await expect(link).not.toBeInViewport();

  await page.keyboard.press('Tab');
  await expect(link).toBeFocused();
  await expect(link).toBeInViewport({ ratio: 1 });

  await page.keyboard.press('Enter');
  await expect(link).not.toBeInViewport();
  await expect(page.getByRole('main')).toBeFocused();
  expect(page.url()).toBe(url);
};

for (const [device, viewport] of [
  ['a computer', { width: 1280, height: 800 }],
  ['a phone', { width: 390, height: 844 }],
] as const) {
  test(`skips the menu of the app on ${device}`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await signIn(page);
    await page.goto('/applications');
    await skipsTheMenu(page);
    await page.keyboard.press('Tab');
    await expect(page.locator('main :focus')).toHaveCount(1);
  });

  test(`skips the menu of the landing page on ${device}`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await page.goto('/');
    await skipsTheMenu(page);
    await page.keyboard.press('Tab');
    await expect(page.locator('main :focus')).toHaveCount(1);
  });
}

// Each of these pages names its own `<main>`: without the id, the link is dead.
for (const path of ['/about', '/privacy']) {
  test(`skips the menu of ${path}`, async ({ page }) => {
    await page.goto(path);
    await skipsTheMenu(page);
  });
}
