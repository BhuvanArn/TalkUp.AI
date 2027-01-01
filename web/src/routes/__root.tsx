import { SkipLink } from '@/components/atoms/skip-link';
import { MAIN_ID } from '@/components/atoms/skip-link/main-id';
import { ChatWidget } from '@/components/organisms/chatbot/ChatWidget';
import { ApplicationTabs } from '@/components/organisms/mobile-nav/ApplicationTabs';
import { MobileTabBar } from '@/components/organisms/mobile-nav/MobileTabBar';
import { MobileTopBar } from '@/components/organisms/mobile-nav/MobileTopBar';
import Sidebar from '@/components/organisms/sidebar';
import { useAuth } from '@/contexts/AuthContext';
import {
  NavigationProvider,
  useNavigation,
} from '@/contexts/NavigationContext';
import { useAuthStatus } from '@/hooks/auth/useServices';
import {
  PHONE_QUERY,
  hasMatchMedia,
  matchesMedia,
  useMediaQuery,
} from '@/hooks/ui/useMediaQuery';
import { usePageScroll } from '@/hooks/ui/usePageScroll';
import useTaliStore, { TALI_BESIDE_PAGE_QUERY } from '@/stores/useTaliStore';
import { emit as emitAuth } from '@/utils/authEmitter';
import {
  Outlet,
  createRootRoute,
  useRouterState,
} from '@tanstack/react-router';
import { TanStackRouterDevtools } from '@tanstack/react-router-devtools';
import {
  type ReactNode,
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react';
import { useTranslation } from 'react-i18next';

import { isNotFound } from './-is-not-found';
import NotFoundPage from './-not-found';
import { PageTitle } from './-page-title';

const PUBLIC_SHELL_PATHS = new Set<string>([
  '/',
  '/about',
  '/privacy',
  '/login',
  '/register',
  '/register-organization',
  '/organization-created',
  '/forgot-password',
  '/reset-password',
  '/verify-email',
  '/shared-note',
]);

/**
 * Its own component so only it, not the root, re-renders on a language switch.
 * `inShell`: it waits inside the app shell, which already paints the page.
 */
const NotFoundPending = ({ inShell = false }: { inShell?: boolean }) => {
  const { t } = useTranslation('landing');
  return (
    <div
      className={
        inShell ? 'h-full w-full' : 'min-h-screen w-full bg-background'
      }
      role="status"
      aria-busy="true"
      aria-label={t('notFound.loading')}
      data-testid="not-found-pending"
    />
  );
};

/**
 * Below `lg` the sidebar is its icon rail unless unfolded (backlog M1).
 * Without `matchMedia` (tests) it starts open, as before.
 */
const startsCollapsed = () => !matchesMedia(TALI_BESIDE_PAGE_QUERY, true);

// The interview takes the whole window: no nav, no Tali (issue 258).
const FOCUS_PATH = /^\/applications\/[^/]+\/simulations\/?$/;

const MAIN_CLASS =
  'w-full overflow-auto border bg-white transition-[margin,border-radius,border-color] duration-240 ease-out motion-reduce:transition-none'; // design-ok: bg-white is the signed-in page surface (the darkest navy in dark), unchanged by this PR

/**
 * The signed-in shell, for app pages and the signed-in 404 alike: nav, page,
 * Tali. Three columns; Tali's is 0 wide while it is closed and below `lg`,
 * where the panel slides over the page. While it is open the page sits in a
 * bordered window, 12 px radius, on the shell's surface (backlog G7). Columns
 * and frame animate together.
 */
const AppShell = ({
  children,
  withTali,
  focus = false,
}: {
  children: ReactNode;
  /** Mounts Tali's panel and offers "Ask Tali" in the nav */
  withTali: boolean;
  /** The page alone, full screen. The nav keeps its state for afterwards. */
  focus?: boolean;
}) => {
  const [isCollapsed, setIsCollapsed] = useState(startsCollapsed);
  const taliOpen = useTaliStore((s) => s.isOpen);
  const pushes = useMediaQuery(TALI_BESIDE_PAGE_QUERY);
  const isPhone = useMediaQuery(PHONE_QUERY);
  const { contextType } = useNavigation();
  const taliPushes = !focus && taliOpen && pushes;
  // Below `lg` Tali lies over the page (full screen on a phone): the page and
  // the nav behind it are out of reach until it closes.
  const taliCovers = !focus && taliOpen && !pushes;
  // The nav folds into its icon rail on its own while Tali takes a column
  // (backlog G2), and from 768 to 1023 px, where a 256 px sidebar would crush
  // the page (backlog M1). The two never hold at once (Tali only takes a
  // column from 1024 px). When the fold ends (Tali closes, the window widens)
  // the nav gets back the state it had before, unless the user unfolded or
  // folded it meanwhile: then their choice stays.
  const narrow = !pushes && hasMatchMedia();
  const autoFold = taliPushes || narrow;
  // Started as a rail because the window was narrow: widening opens it.
  const navBeforeFold = useRef<boolean | null>(isCollapsed ? false : null);
  useEffect(() => {
    if (autoFold) {
      setIsCollapsed((current) => {
        if (navBeforeFold.current === null) navBeforeFold.current = current;
        return true;
      });
    } else if (navBeforeFold.current !== null) {
      setIsCollapsed(navBeforeFold.current);
      navBeforeFold.current = null;
    }
  }, [autoFold]);
  const setNavCollapsed = useCallback((collapsed: boolean) => {
    navBeforeFold.current = null;
    setIsCollapsed(collapsed);
  }, []);
  const pageScroll = usePageScroll();

  if (focus) {
    return (
      <div className="h-dvh w-full">
        {/* Keeps a focused control clear of a StickyAction. */}
        <main
          {...pageScroll}
          className="bg-surface h-full w-full overflow-auto max-lg:has-data-sticky-action:scroll-pb-32"
        >
          {children}
        </main>
        <TanStackRouterDevtools position="bottom-left" />
      </div>
    );
  }

  // Phones (backlog M1): top bar, the page, bottom tab bar. Tali's panel
  // covers the whole screen, the bars included. The keys, shared with the
  // wide layout, keep the page and Tali mounted when the window crosses
  // 768 px (a phone turned sideways): their state survives the switch.
  if (isPhone) {
    return (
      <div className="flex h-dvh w-full flex-col bg-surface-sidebar">
        <SkipLink key="skip-link" inert={taliCovers} />
        <MobileTopBar key="top-bar" inert={taliCovers} />
        {contextType === 'application' && (
          <ApplicationTabs key="application-tabs" inert={taliCovers} />
        )}
        <main
          key="main"
          id={MAIN_ID}
          inert={taliCovers}
          className="min-h-0 w-full flex-1 overflow-auto bg-white" // design-ok: bg-white is the signed-in page surface, as on wider screens
          {...pageScroll}
        >
          {children}
        </main>
        <MobileTabBar key="tab-bar" withTali={withTali} inert={taliCovers} />
        {withTali && <ChatWidget key="tali" />}
      </div>
    );
  }

  return (
    <div
      data-tali={taliPushes ? 'open' : undefined}
      className={`grid h-screen w-full bg-surface-sidebar transition-[grid-template-columns] duration-240 ease-out motion-reduce:transition-none ${
        isCollapsed ? '[--nav:64px]' : '[--nav:256px]'
      } ${taliPushes ? '[--tali:27rem]' : '[--tali:0px]'} grid-cols-[var(--nav)_minmax(0,1fr)_var(--tali)]`}
    >
      <SkipLink key="skip-link" inert={taliCovers} />
      <Sidebar
        key="sidebar"
        isCollapsed={isCollapsed}
        setIsCollapsed={setNavCollapsed}
        askTali={withTali}
        framed={taliPushes}
        inert={taliCovers}
      />
      <main
        key="main"
        id={MAIN_ID}
        inert={taliCovers}
        className={`${MAIN_CLASS} ${
          taliPushes
            ? 'my-2 rounded-card border-border'
            : // Transparent, not absent: no shift when the frame shows.
              'rounded-none border-transparent'
        }`}
        {...pageScroll}
      >
        {children}
      </main>
      {withTali ? (
        <ChatWidget key="tali" />
      ) : (
        <div key="tali-column" aria-hidden="true" />
      )}
      <TanStackRouterDevtools key="devtools" position="top-right" />
    </div>
  );
};

const RootComponent = () => {
  const pathname = useRouterState({
    select: (s) => s.resolvedLocation?.pathname ?? s.location.pathname,
  });
  // A 404 matches no path, so PUBLIC_SHELL_PATHS can't classify it — ask the
  // router directly. Verified against @tanstack/router-core Matches.d.ts:49,72.
  const isNotFoundMatch = useRouterState({ select: isNotFound });
  // 404s run no route guard, so AuthContext never populates — read the query.
  // `anonymousAllowed` stops a logged-out 401 from escalating to refresh-then-redirect:
  // the interceptor's no-redirect list is keyed on pathname and a 404 URL is never on it,
  // so without this an anonymous visitor lands on /login instead of this page.
  //
  // The flag is scoped to 404s so every other route keeps sharing the plain cache key
  // with the rest of the app (the sidebar's OrgViewFlip) instead of fetching twice.
  // The authed 404 does still pay one extra fetch — it holds the anonymous key while the
  // sidebar it renders holds the plain one. Left as-is: the flag keys the cache entry, so
  // deriving it from this query's own result would flip the key once auth resolved and
  // re-fetch under the plain key anyway, rather than saving the request.
  //
  // `isLoading`, not `isPending`: pending stays true while a fetch is *paused* (offline),
  // where the query function never runs, so the wait below would never end.
  const { data: authStatus, isLoading: authLoading } = useAuthStatus({
    anonymousAllowed: isNotFoundMatch,
  });
  const { isAuthenticated } = useAuth();
  const usePublicShell = PUBLIC_SHELL_PATHS.has(pathname);

  // Loaded straight on a 404, the app has run no guard, so AuthContext still
  // says signed out: the sidebar would show the public nav (Login, Register)
  // beside a working "Ask Tali". Tell it what the query found, as the guards do.
  const authedNotFound =
    isNotFoundMatch && authStatus?.isAuthenticated === true;
  useEffect(() => {
    if (authedNotFound && !isAuthenticated) emitAuth(true);
  }, [authedNotFound, isAuthenticated]);

  if (isNotFoundMatch) {
    const isAuthed = authStatus?.isAuthenticated ?? false;

    // Navigating into a 404 swaps this query's cache key, so `data` is briefly
    // undefined. Every part of this page differs by auth state (logo, CTAs, sidebar),
    // so there is nothing neutral to show: committing to a variant here would send an
    // authed user to the anonymous page and then jump them into the sidebar layout.
    // Only a real in-flight fetch waits — an offline/paused query falls through and
    // renders the anonymous variant rather than hanging on a blank page.
    if (authLoading) {
      // Already signed in within the app (a broken in-app link): wait inside
      // the same shell, so the nav keeps its state and Tali stays open with
      // its conversation.
      if (isAuthenticated) {
        return (
          <NavigationProvider>
            <AppShell withTali>
              <NotFoundPending inShell />
            </AppShell>
          </NavigationProvider>
        );
      }
      return <NotFoundPending />;
    }

    if (!isAuthed) {
      return (
        <NavigationProvider>
          <div className="min-h-screen w-full bg-background text-text">
            <main>
              <NotFoundPage isAuthenticated={false} />
            </main>
            <TanStackRouterDevtools position="top-right" />
          </div>
        </NavigationProvider>
      );
    }

    return (
      <NavigationProvider>
        <AppShell withTali>
          <NotFoundPage isAuthenticated />
        </AppShell>
      </NavigationProvider>
    );
  }

  if (usePublicShell) {
    return (
      <NavigationProvider>
        <div className="min-h-screen w-full bg-background text-text">
          <Outlet />
          <TanStackRouterDevtools position="top-right" />
        </div>
      </NavigationProvider>
    );
  }

  return (
    <NavigationProvider>
      {/* App-wide assistant, grounded in the current route's data (issue 197).
          Gated on auth: chatting signed out would 401 and bounce to /login.
          Same element as the signed-in 404, so the nav keeps its state. */}
      <AppShell withTali={isAuthenticated} focus={FOCUS_PATH.test(pathname)}>
        <Outlet />
      </AppShell>
    </NavigationProvider>
  );
};

const Root = () => (
  <>
    <PageTitle />
    <RootComponent />
  </>
);

export const Route = createRootRoute({
  component: Root,
});
