import { changeLanguage } from '@/i18n';
import {
  Navigate,
  Outlet,
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from '@tanstack/react-router';
import { act, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { PageTitle } from './-page-title';

const root = createRootRoute({
  component: () => (
    <>
      <PageTitle />
      <Outlet />
    </>
  ),
  notFoundComponent: () => null,
});
const page = (path: string, component = () => <p>{path}</p>) =>
  createRoute({ getParentRoute: () => root, path, component });
const routeTree = root.addChildren([
  page('/login'),
  page('/register'),
  page('/agenda'),
  // Signed in, `/` renders and then leaves, as the real one does.
  page('/', () => <Navigate to={'/agenda' as string} />),
]);

const openAt = async (path: string) => {
  const router = createRouter({
    routeTree,
    history: createMemoryHistory({ initialEntries: [path] }),
  });
  render(<RouterProvider router={router as never} />);
  const announcer = await screen.findByTestId('page-announcer');
  // The page shows before its load has ended. Leaving then, the router has no
  // previous page, so nothing is announced.
  await waitFor(() => expect(router.state.resolvedLocation).toBeDefined());
  const heard: string[] = [];
  new MutationObserver(() => heard.push(announcer.textContent ?? '')).observe(
    announcer,
    { childList: true, characterData: true, subtree: true },
  );
  return {
    announcer,
    heard,
    go: (to: string) => act(() => router.navigate({ to })),
  };
};

describe('PageTitle', () => {
  afterEach(async () => {
    await act(async () => {
      await changeLanguage('en');
    });
  });

  it('names the page, in the language of the app', async () => {
    await openAt('/login');
    expect(document.title).toBe('Login | TalkUp');
    await act(async () => {
      await changeLanguage('fr');
    });
    expect(document.title).toBe('Connexion | TalkUp');
  });

  it('announces the pages after the first one', async () => {
    const { announcer, go } = await openAt('/login');
    expect(announcer).toBeEmptyDOMElement();
    await go('/register');
    await waitFor(() =>
      expect(announcer).toHaveTextContent('Register | TalkUp'),
    );
  });

  it('does not announce a page that only redirects', async () => {
    const { announcer, heard, go } = await openAt('/login');
    await go('/');
    await waitFor(() => expect(announcer).toHaveTextContent('Agenda | TalkUp'));
    expect(heard).toEqual(['Agenda | TalkUp']);
  });

  it('names a page that does not exist', async () => {
    await openAt('/nope');
    expect(document.title).toBe('Page not found | TalkUp');
  });
});
