import { expect, test } from '@playwright/test';

// #344: the signed-in page scrolls inside <main>. A new page must open at the
// top, and Back must return to the place left in the list.
const apps = Array.from({ length: 40 }, (_, i) => ({
  applicationId: `01890000-0000-7000-8000-${String(i).padStart(12, '0')}`,
  companyName: `Company ${i}`,
  jobTitle: 'SRE Junior',
  status: 'sent',
  offerUrl: null,
  offerDetails: null,
  cvDetails: null,
  appliedAt: '2026-07-01T00:00:00.000Z',
  updatedAt: '2026-07-08T00:00:00.000Z',
}));

test.beforeEach(async ({ page }) => {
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
    route.fulfill({ json: apps }),
  );
  // An unmocked 401 would reload the app on /login, and forget the positions.
  await page.route('**/v1/api/applications/*/roadmap', (route) =>
    route.fulfill({ status: 404, json: {} }),
  );
  await page.route('**/v1/api/applications/*/simulations', (route) =>
    route.fulfill({ json: [] }),
  );
});

test('a new page opens at the top and Back returns to the place in the list', async ({
  page,
}) => {
  // Short enough for the application's page to scroll too.
  await page.setViewportSize({ width: 1280, height: 260 });
  await page.goto('/applications');
  const main = page.getByRole('main');
  const scrollTop = () => main.evaluate((el) => el.scrollTop);

  const train = main.getByRole('button', { name: /open the roadmap/i }).nth(20);
  await train.scrollIntoViewIfNeeded();
  const left = await scrollTop();
  expect(left).toBeGreaterThan(200);

  await train.click();
  await expect(page).toHaveURL(/\/roadmap$/);
  await expect.poll(scrollTop).toBe(0);

  await page.goBack();
  await expect(page).toHaveURL(/\/applications$/);
  // The browser may shift the list by a pixel as it settles.
  await expect
    .poll(async () => Math.abs((await scrollTop()) - left))
    .toBeLessThanOrEqual(2);
});
