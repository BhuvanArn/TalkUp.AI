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

    // The interview step asks for the date; it can wait.
    await page
      .getByRole('dialog', { name: 'When is the interview?' })
      .getByRole('button', { name: 'I don’t know yet' })
      .click();
    await expect(
      interviewColumn.getByRole('button', { name: 'Add the interview date' }),
    ).toBeVisible();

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

    // dnd-kit KeyboardSensor: focus the card's handle, Space to pick up, one
    // arrow per column, Space to drop.
    const handle = page.getByTestId('kanban-column-sent').getByRole('button', {
      name: 'Move Datadog Paris',
    });
    await handle.focus();
    await page.keyboard.press('Space');
    await expect(handle).toHaveAttribute('aria-pressed', 'true');
    await page.keyboard.press('ArrowRight');
    await expect(
      page.getByText('Datadog Paris is over Interview.'),
    ).toBeAttached();
    await page.keyboard.press('Space');

    // The status PATCH fired and the card landed in the next column.
    await expect
      .poll(() => patchBody?.status, { timeout: 5000 })
      .toBe('interview');
    await expect(
      page.getByTestId('kanban-column-interview').getByText('Datadog Paris'),
    ).toBeVisible();
    // The date question keeps the focus dnd-kit gives back to the card.
    await expect(
      page.getByRole('textbox', { name: 'Interview date' }),
    ).toBeFocused();
  });

  test('keeps a card on screen and focused through a keyboard drag on a long board', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 820, height: 700 });
    let current = Array.from({ length: 8 }, (_, i) => ({
      ...app,
      applicationId: app.applicationId.replace(/1$/, String(i + 1)),
      companyName: `Company ${i + 1}`,
      interviewAt: '2027-01-12T11:00:00.000Z',
    }));
    await page.route('**/v1/api/applications', (route) =>
      route.fulfill({ json: current }),
    );
    await page.route('**/v1/api/applications/*', (route) => {
      const { status } = route.request().postDataJSON() as { status: string };
      const id = route.request().url().split('/').at(-1);
      current = current.map((a) =>
        a.applicationId === id ? { ...a, status } : a,
      );
      return route.fulfill({
        json: current.find((a) => a.applicationId === id),
      });
    });
    await page.goto('/applications');
    const handle = page.getByRole('button', { name: 'Move Company 8' });
    await handle.focus();
    await page.keyboard.press('Space');
    await expect(handle).toHaveAttribute('aria-pressed', 'true');
    // Accepted is on the second row at this width.
    for (const column of ['Interview', 'Accepted']) {
      await page.keyboard.press('ArrowRight');
      await expect(
        page.getByText(`Company 8 is over ${column}.`),
      ).toBeAttached();
      await expect(handle).toBeInViewport({ ratio: 1 });
    }
    // Up to the first row and dropped as fast as a hand can: a scroll still
    // running would leave the card over the row below.
    await page.keyboard.press('ArrowUp');
    await page.waitForTimeout(50);
    await page.keyboard.press('Space');
    const name = page
      .getByTestId('kanban-column-interview')
      .getByRole('button', { name: /^Company 8/ });
    await expect(name).toBeFocused();
    await expect(name).toBeInViewport();
  });

  test('drags a card by its name into another column, without opening it (#284, #379)', async ({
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
    // Grab the card by its name, which is also the button that opens it.
    const body = sentColumn.getByRole('button', { name: /^Datadog Paris/ });
    await expect(body).toBeVisible();
    const cursor = () => body.evaluate((el) => getComputedStyle(el).cursor);
    expect(await cursor()).toBe('pointer');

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
    await expect(
      page.getByText('The status of Datadog Paris wasn’t saved.'),
    ).toBeVisible();
    await expect(page.getByRole('dialog')).toHaveCount(0);

    // After the failed PATCH, onError restores the snapshot: card is back in
    // "sent" and absent from "interview".
    await expect(
      page.getByTestId('kanban-column-sent').getByText('Datadog Paris'),
    ).toBeVisible();
    await expect(
      page.getByTestId('kanban-column-interview').getByText('Datadog Paris'),
    ).toBeHidden();
  });

  test('gives the focus back to the card when a keyboard move is refused', async ({
    page,
  }) => {
    await page.route('**/v1/api/applications', (route) =>
      route.fulfill({ json: [app] }),
    );
    await page.route(`**/v1/api/applications/${app.applicationId}`, (route) =>
      route.fulfill({ status: 500, json: { message: 'boom' } }),
    );
    await page.goto('/applications');
    const handle = page.getByRole('button', { name: 'Move Datadog Paris' });
    await handle.focus();
    await page.keyboard.press('Space');
    await expect(handle).toHaveAttribute('aria-pressed', 'true');
    for (const column of ['Interview', 'Accepted']) {
      await page.keyboard.press('ArrowRight');
      await expect(
        page.getByText(`Datadog Paris is over ${column}.`),
      ).toBeAttached();
    }
    await page.keyboard.press('Space');
    await expect(
      page.getByText('The status of Datadog Paris wasn’t saved.'),
    ).toBeVisible();
    await expect(
      page
        .getByTestId('kanban-column-sent')
        .getByRole('button', { name: /^Datadog Paris/ }),
    ).toBeFocused();
  });
});
