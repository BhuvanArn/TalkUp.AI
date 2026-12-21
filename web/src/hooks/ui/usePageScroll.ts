import { type RouterState, useRouterState } from '@tanstack/react-router';
import { type UIEvent, useLayoutEffect, useRef, useState } from 'react';

// Scroll position of each history entry. In memory: a reload forgets them.
const positions = new Map<string, number>();

/**
 * The location whose page is on screen. While the next page loads, `location`
 * already names it; `resolvedLocation` only follows a frame after its content.
 */
const locationOnScreen = ({
  isLoading,
  resolvedLocation,
  location,
}: Pick<RouterState, 'isLoading' | 'resolvedLocation' | 'location'>) =>
  isLoading ? (resolvedLocation ?? location) : location;

/**
 * Scroll of the app shell's `<main>`, which scrolls in place of the window: a
 * new page opens at the top, Back and Forward return to where the page was,
 * and a change of search params (a filter) leaves it alone. Spread the result
 * on the `<main>`.
 *
 * Not the router's own `scrollRestoration`: it files a scroll made while the
 * next page loads under that page, which then opens scrolled down, and it
 * restores every scroll area, so Back would move Tali's conversation.
 */
export const usePageScroll = () => {
  const key = useRouterState({
    select: (state) => {
      const { state: entry, href } = locationOnScreen(state);
      return entry.__TSR_key ?? href;
    },
  });
  const pathname = useRouterState({
    select: (state) => locationOnScreen(state).pathname,
  });
  // State, not a ref: leaving the interview, the shell mounts another `<main>`
  // after the location changed, and that one takes the position.
  const [main, setMain] = useState<HTMLElement | null>(null);
  const lastPathname = useRef<string | null>(null);

  useLayoutEffect(() => {
    if (!main) return;
    const samePage = lastPathname.current === pathname;
    lastPathname.current = pathname;
    const saved = positions.get(key);
    if (saved !== undefined) {
      main.scrollTop = saved;
      return;
    }
    if (!samePage) main.scrollTop = 0;
    // Saved now too: a page left without scrolling fires no scroll event.
    positions.set(key, main.scrollTop);
  }, [main, key, pathname]);

  return {
    ref: setMain,
    onScroll: (event: UIEvent<HTMLElement>) => {
      positions.set(key, event.currentTarget.scrollTop);
    },
  };
};
