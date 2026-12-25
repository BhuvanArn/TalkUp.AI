import { expect, test } from '@playwright/test';

const app = {
  applicationId: '01890000-0000-7000-8000-000000000001',
  companyName: 'Datadog Paris',
  jobTitle: 'SRE Junior',
  status: 'sent',
  offerUrl: 'https://example.com/job',
  offerDetails: null,
  cvDetails: null,
  appliedAt: '2026-07-01T00:00:00.000Z',
  updatedAt: '2026-07-08T00:00:00.000Z',
};

test.describe('applications kanban', () => {
  test.beforeEach(async ({ page }) => {
    // /auth/status is additive since #151: besides `authenticated` it now
    // returns the caller's org `role` and `organizationId`. /applications has no
    // role gate (requiresAuth only), so a plain user with no org is the right
    // stub — mirror the real payload shape so the guard reads the same fields it
    // would in the real-backend e2e run. A no-org account is `role: 'none'` (the
    // user entity default); `'user'` is an org-*member* role and the backend only
    // ever sets it alongside a non-null organizationId, so `'user'` + null org is
    // a payload the real API never emits. (#190)
    await page.route('**/v1/api/auth/status', (route) =>
      route.fulfill({
        json: { authenticated: true, role: 'none', organizationId: null },
      }),
    );
    // The sidebar's account switcher mounts on every authenticated page and
    // fetches the current user. Left unmocked it hits the real backend (now
    // running in e2e CI), gets a 401, and the axios interceptor's failed-refresh
    // path redirects the whole app to /login — so the page under test never
    // renders. Serve a stub profile so the switcher is satisfied and we stay on
    // /applications.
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
  });

  test('shows the empty state with a single CTA and no add button', async ({
    page,
  }) => {
    await page.route('**/v1/api/applications', (route) =>
      route.fulfill({ json: [] }),
    );
    await page.goto('/applications');
    await expect(page.getByText('No applications yet')).toBeVisible();
    await expect(
      page.getByRole('link', { name: 'Create my first application' }),
    ).toBeVisible();
    // The page's "+ Add a job offer" button only appears once an application
    // exists; the empty state's own CTA is the sole entry point.
    await expect(
      page
        .getByRole('main')
        .getByRole('link', { name: 'Add a job offer', exact: true }),
    ).toHaveCount(0);
  });

  // A real browser: jsdom neither clips the dialog nor moves the focus on Tab.
  test('keeps the keyboard in the delete dialog, shown whole on a phone', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.route('**/v1/api/applications', (route) =>
      route.fulfill({ json: [app] }),
    );
    await page.goto('/applications');
    const actions = page.getByLabel('Application actions');
    await actions.click();
    await page.getByRole('menuitem', { name: 'Delete' }).click();

    const dialog = page.getByRole('dialog');
    const cancel = dialog.getByRole('button', { name: 'Cancel' });
    const confirm = dialog.getByRole('button', { name: 'Delete' });
    await expect(dialog).toBeInViewport({ ratio: 1 });
    await expect(cancel).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(confirm).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(cancel).toBeFocused();

    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(actions).toBeFocused();
  });

  test('renders a card in its column and persists a menu status change', async ({
    page,
  }) => {
    let current = { ...app };
    await page.route('**/v1/api/applications', (route) =>
      route.fulfill({ json: [current] }),
    );
    await page.route(`**/v1/api/applications/${app.applicationId}`, (route) => {
      const body = route.request().postDataJSON() as { status: string };
      current = { ...current, status: body.status };
      return route.fulfill({ json: current });
    });

    await page.goto('/applications');
    const sentColumn = page.getByTestId('kanban-column-sent');
    await expect(sentColumn.getByText('Datadog Paris')).toBeVisible();
    // With an application, the page's own add button shows (the same
    // locator as the empty-state test, so that check is not vacuous).
    await expect(
      page
        .getByRole('main')
        .getByRole('link', { name: 'Add a job offer', exact: true }),
    ).toBeVisible();

    await page.getByLabel('Application actions').click();
    await page.getByRole('menuitem', { name: 'Interview' }).click();

    const interviewColumn = page.getByTestId('kanban-column-interview');
    await expect(interviewColumn.getByText('Datadog Paris')).toBeVisible();

    // Reload: the mocked list now serves the updated status — the card stays.
    await page.reload();
    await expect(
      page.getByTestId('kanban-column-interview').getByText('Datadog Paris'),
    ).toBeVisible();
  });

  test('moves a card to another column with a keyboard drag', async ({
    page,
  }) => {
    let current = { ...app };
    let patchBody: { status: string } | null = null;
    await page.route('**/v1/api/applications', (route) =>
      route.fulfill({ json: [current] }),
    );
    await page.route(`**/v1/api/applications/${app.applicationId}`, (route) => {
      patchBody = route.request().postDataJSON() as { status: string };
      current = { ...current, status: patchBody.status };
      return route.fulfill({ json: current });
    });

    await page.goto('/applications');
    await expect(
      page.getByTestId('kanban-column-sent').getByText('Datadog Paris'),
    ).toBeVisible();

    // dnd-kit KeyboardSensor: focus the draggable handle, Space to pick up,
    // arrows to move toward the next column, Space to drop.
    const handle = page.getByTestId('kanban-column-sent').getByRole('button', {
      name: 'Datadog Paris',
    });
    await handle.focus();
    await page.keyboard.press('Space');
    // Move right across columns; several steps to clear the 25px keyboard delta.
    for (let i = 0; i < 12; i++) {
      await page.keyboard.press('ArrowRight');
    }
    await page.keyboard.press('Space');

    // The status PATCH fired and the card landed in a later column.
    await expect
      .poll(() => patchBody?.status, { timeout: 5000 })
      .not.toBeUndefined();
    await expect(
      page
        .getByTestId(`kanban-column-${current.status}`)
        .getByText('Datadog Paris'),
    ).toBeVisible();
    expect(current.status).not.toBe('sent');
  });

  test('drags a card by its body into another column (#284)', async ({
    page,
  }) => {
    let current = { ...app };
    let patchBody: { status: string } | null = null;
    await page.route('**/v1/api/applications', (route) =>
      route.fulfill({ json: [current] }),
    );
    await page.route(`**/v1/api/applications/${app.applicationId}`, (route) => {
      patchBody = route.request().postDataJSON() as { status: string };
      current = { ...current, status: patchBody.status };
      return route.fulfill({ json: current });
    });

    await page.goto('/applications');
    const sentColumn = page.getByTestId('kanban-column-sent');
    const interviewColumn = page.getByTestId('kanban-column-interview');
    // Grab the card by its "Sent …" line, well away from the header.
    const body = sentColumn.getByText(/^Sent /);
    await expect(body).toBeVisible();

    // The header (role="button" from dnd-kit) shows the card's grab cursor,
    // not the base pointer of buttons.
    const header = sentColumn.getByRole('button', { name: 'Datadog Paris' });
    const cursor = () => header.evaluate((el) => getComputedStyle(el).cursor);
    expect(await cursor()).toBe('grab');

    const from = await body.boundingBox();
    const to = await interviewColumn.boundingBox();
    if (!from || !to) throw new Error('board not laid out');
    await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
    await page.mouse.down();
    await page.mouse.move(to.x + to.width / 2, to.y + 80, { steps: 12 });
    expect(await cursor()).toBe('grabbing');
    await page.mouse.up();

    await expect.poll(() => patchBody?.status).toBe('interview');
    await expect(interviewColumn.getByText('Datadog Paris')).toBeVisible();
    // The release did not open anything: still on the board.
    await expect(page).toHaveURL(/\/applications$/);
  });

  test('rolls the card back to its column when the status update fails', async ({
    page,
  }) => {
    await page.route('**/v1/api/applications', (route) =>
      route.fulfill({ json: [app] }),
    );
    // The PATCH always fails — the optimistic move must roll back.
    await page.route(`**/v1/api/applications/${app.applicationId}`, (route) =>
      route.fulfill({ status: 500, json: { message: 'boom' } }),
    );

    await page.goto('/applications');
    await page.getByLabel('Application actions').click();
    await page.getByRole('menuitem', { name: 'Interview' }).click();

    // After the failed PATCH, onError restores the snapshot: card is back in
    // "sent" and absent from "interview".
    await expect(
      page.getByTestId('kanban-column-sent').getByText('Datadog Paris'),
    ).toBeVisible();
    await expect(
      page.getByTestId('kanban-column-interview').getByText('Datadog Paris'),
    ).toBeHidden();
  });
});
