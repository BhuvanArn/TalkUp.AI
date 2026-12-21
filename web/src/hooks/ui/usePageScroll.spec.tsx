import {
  Outlet,
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from '@tanstack/react-router';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { usePageScroll } from './usePageScroll';

/** The real router around a shell-like `<main>`; `/slow` waits for `open()`. */
const renderApp = async () => {
  let open = () => {};
  const opened = new Promise<void>((resolve) => {
    open = resolve;
  });
  const rootRoute = createRootRoute({
    component: function Shell() {
      return (
        <main {...usePageScroll()}>
          <Outlet />
        </main>
      );
    },
  });
  const page = (path: string, beforeLoad?: () => Promise<void>) =>
    createRoute({
      getParentRoute: () => rootRoute,
      path,
      beforeLoad,
      component: () => <p>{path}</p>,
    });
  const router = createRouter({
    routeTree: rootRoute.addChildren([
      page('/list'),
      page('/detail'),
      page('/slow', () => opened),
    ]),
    history: createMemoryHistory({ initialEntries: ['/list'] }),
  });
  render(<RouterProvider router={router as never} />);
  await screen.findByText('/list');

  const go = (href: string, replace = false) =>
    act(() => router.navigate({ href, replace } as never));
  const start = (href: string) =>
    act(() => {
      void router.navigate({ href } as never);
    });
  const back = async (text: string) => {
    act(() => router.history.back());
    await screen.findByText(text);
  };
  return { go, start, back, open };
};

const main = () => screen.getByRole('main');
// What a user's scroll does: jsdom has no layout, so it is set by hand.
const scrollMain = (top: number) => {
  main().scrollTop = top;
  fireEvent.scroll(main());
};

describe('usePageScroll', () => {
  it('opens a new page at the top', async () => {
    const { go } = await renderApp();
    scrollMain(600);
    await go('/detail');
    expect(screen.getByText('/detail')).toBeInTheDocument();
    expect(main().scrollTop).toBe(0);
  });

  it('returns to the position of the page on Back', async () => {
    const { go, back } = await renderApp();
    scrollMain(600);
    await go('/detail');
    scrollMain(80);
    await back('/list');
    expect(main().scrollTop).toBe(600);
  });

  it('opens a page at the top again when it is visited anew', async () => {
    const { go } = await renderApp();
    scrollMain(600);
    await go('/detail');
    await go('/list');
    expect(main().scrollTop).toBe(0);
  });

  it('leaves the page alone when only its search changes, and still finds it on Back', async () => {
    const { go, back } = await renderApp();
    scrollMain(600);
    await go('/list?q=data', true);
    expect(main().scrollTop).toBe(600);
    await go('/detail');
    expect(main().scrollTop).toBe(0);
    await back('/list');
    expect(main().scrollTop).toBe(600);
  });

  it('files a scroll made while the next page loads under the page on screen', async () => {
    const { start, back, open } = await renderApp();
    scrollMain(600);
    // Not awaited: React must render the loading state before the scroll.
    start('/slow');
    scrollMain(700);
    await act(async () => open());
    await screen.findByText('/slow');
    expect(main().scrollTop).toBe(0);
    await back('/list');
    expect(main().scrollTop).toBe(700);
  });
});
