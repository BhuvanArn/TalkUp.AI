import { expect, test } from '@playwright/test';

test.describe('Landing page', () => {
  test('renders landing nav and hero on /', async ({ page }) => {
    await page.goto('/');
    await expect(page).toHaveURL('/');
    await expect(
      page.getByRole('link', { name: /talkup home/i }).first(),
    ).toBeVisible();
    await expect(
      page.getByRole('link', { name: /^log in$/i }).first(),
    ).toBeVisible();
    await expect(
      page.getByRole('link', { name: /create an account/i }).first(),
    ).toBeVisible();
  });

  test('does not render the app sidebar on /', async ({ page }) => {
    await page.goto('/');
    // Counting on a page that has not rendered yet would always pass.
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page.locator('aside')).toHaveCount(0);
  });

  // Tailwind drops a class whose token does not exist, without an error: only
  // the computed style shows that the band is there.
  test('gives the dark theme one strong band', async ({ page }) => {
    await page.goto('/');
    const statement = page.getByText(/a strong profile can still lose/i);
    await expect(statement).toHaveCSS('text-shadow', 'none');
    await page.evaluate(() => document.documentElement.classList.add('dark'));
    await expect(statement).not.toHaveCSS('text-shadow', 'none');
    await expect(page.locator('section').filter({ has: statement })).toHaveCSS(
      'background-color',
      'rgb(12, 21, 38)',
    );
  });
});

test.describe('Auth pages shell', () => {
  for (const path of [
    '/login',
    '/register',
    '/forgot-password',
    '/reset-password',
    '/verify-email',
  ]) {
    test(`renders logo + back-to-home link on ${path}`, async ({ page }) => {
      await page.goto(path);
      await expect(
        page.getByRole('link', { name: /talkup home/i }),
      ).toBeVisible();
      await expect(
        page.getByRole('link', { name: /back to home/i }),
      ).toBeVisible();
    });

    test(`back-to-home link navigates to / from ${path}`, async ({ page }) => {
      await page.goto(path);
      await page.getByRole('link', { name: /back to home/i }).click();
      await expect(page).toHaveURL('/');
    });

    test(`does not render the app sidebar on ${path}`, async ({ page }) => {
      await page.goto(path);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      // The benefits panel is an `aside` too: the sidebar is the one with a nav.
      await expect(page.getByRole('navigation')).toHaveCount(0);
    });
  }
});
