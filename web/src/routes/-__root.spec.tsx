import { changeLanguage } from '@/i18n';
import useTaliStore from '@/stores/useTaliStore';
import { act, fireEvent, render, screen } from '@testing-library/react';
import i18next from 'i18next';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { Route } from './__root';

const routerStateMock = vi.fn();
const useAuthStatusMock = vi.fn();
const useAuthMock = vi.fn(() => ({ isAuthenticated: false }));
const emitAuthMock = vi.fn();

vi.mock('@tanstack/react-router', () => ({
  Outlet: () => <div data-testid="outlet" />,
  createRootRoute: (opts: any) => ({ options: opts }),
  useRouterState: ({ select }: any) => {
    const state = routerStateMock();
    // Every router location has a history state; the tests only name the path.
    return select({ ...state, location: { state: {}, ...state.location } });
  },
  useRouter: () => ({ subscribe: () => () => {} }),
  Link: ({ children, to, ...rest }: any) => (
    <a href={to} {...rest}>
      {children}
    </a>
  ),
}));

vi.mock('@tanstack/react-router-devtools', () => ({
  TanStackRouterDevtools: () => null,
}));

vi.mock('@/hooks/auth/useServices', () => ({
  // Forward args: the not-found branch depends on which variant the root asks for.
  useAuthStatus: (options?: unknown) => useAuthStatusMock(options),
}));

vi.mock('@/components/organisms/sidebar', () => ({
  default: ({
    isCollapsed,
    setIsCollapsed,
    askTali,
    framed,
    inert,
  }: {
    isCollapsed: boolean;
    setIsCollapsed: (collapsed: boolean) => void;
    askTali?: boolean;
    framed?: boolean;
    inert?: boolean;
  }) => (
    <div
      data-testid="sidebar"
      data-collapsed={String(isCollapsed)}
      data-ask-tali={String(!!askTali)}
      data-framed={String(!!framed)}
      data-inert={String(!!inert)}
    >
      <button type="button" onClick={() => setIsCollapsed(!isCollapsed)}>
        toggle nav
      </button>
    </div>
  ),
}));

vi.mock('@/components/organisms/chatbot/ChatWidget', () => ({
  ChatWidget: () => <div data-testid="tali-panel" />,
}));

vi.mock('@/components/organisms/landing-nav', () => ({
  default: () => <div data-testid="landing-nav" />,
}));

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => useAuthMock(),
}));

vi.mock('@/utils/authEmitter', () => ({
  emit: (v: boolean) => emitAuthMock(v),
}));

vi.mock('@/contexts/NavigationContext', () => ({
  NavigationProvider: ({ children }: any) => <>{children}</>,
  useNavigation: () => ({ contextType: 'root' }),
}));

vi.mock('@/components/organisms/mobile-nav/MobileTopBar', () => ({
  MobileTopBar: () => <header data-testid="mobile-top-bar" />,
}));

vi.mock('@/components/organisms/mobile-nav/MobileTabBar', () => ({
  MobileTabBar: ({ withTali }: { withTali: boolean }) => (
    <nav data-testid="mobile-tab-bar" data-with-tali={String(withTali)} />
  ),
}));

vi.mock('@/components/organisms/mobile-nav/ApplicationTabs', () => ({
  ApplicationTabs: () => <nav data-testid="application-tabs" />,
}));

vi.mock('./-not-found', () => ({
  default: ({ isAuthenticated }: { isAuthenticated: boolean }) => (
    <div data-testid="not-found">{isAuthenticated ? 'authed' : 'anon'}</div>
  ),
}));

const RootComponent = (Route as any).options.component;

// The shape the router actually produces for an unmatched URL: the root match
// stays `success` and carries globalNotFound. A nested `notFound()` throw is the
// `status: 'notFound'` shape instead — both must route to the 404 shell.
const notFoundState = {
  matches: [{ status: 'success', globalNotFound: true }],
  location: { pathname: '/zzz' },
};

const nestedNotFoundState = {
  matches: [{ status: 'success' }, { status: 'notFound' }],
  location: { pathname: '/zzz' },
};

describe('RootComponent not-found shell', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useAuthStatusMock.mockReturnValue({ data: undefined, isLoading: true });
    useAuthMock.mockReturnValue({ isAuthenticated: false });
  });

  it('hides the sidebar for an anonymous visitor', () => {
    routerStateMock.mockReturnValue(notFoundState);
    useAuthStatusMock.mockReturnValue({
      data: { isAuthenticated: false },
      isLoading: false,
    });
    render(<RootComponent />);
    expect(screen.getByTestId('not-found')).toHaveTextContent('anon');
    expect(screen.queryByTestId('sidebar')).not.toBeInTheDocument();
  });

  it('names the page', () => {
    useAuthStatusMock.mockReturnValue({ data: undefined, isLoading: false });
    routerStateMock.mockReturnValue(notFoundState);
    render(<RootComponent />);
    expect(document.title).toBe('Page not found | TalkUp');
  });

  it('holds the anonymous 404 in the main landmark', () => {
    useAuthStatusMock.mockReturnValue({
      data: undefined,
      isLoading: false,
    });
    routerStateMock.mockReturnValue(notFoundState);
    render(<RootComponent />);
    expect(screen.getByRole('main')).toContainElement(
      screen.getByTestId('not-found'),
    );
  });

  it('renders the 404 shell for a nested notFound() throw', () => {
    routerStateMock.mockReturnValue(nestedNotFoundState);
    useAuthStatusMock.mockReturnValue({
      data: { isAuthenticated: false },
      isLoading: false,
    });
    render(<RootComponent />);
    expect(screen.getByTestId('not-found')).toBeInTheDocument();
    expect(screen.queryByTestId('outlet')).not.toBeInTheDocument();
  });

  // Committing to a variant while auth is unresolved would show an authed user the
  // anonymous page, then jump them into the sidebar layout once it settles.
  it('renders neither variant while the auth request is in flight', () => {
    routerStateMock.mockReturnValue(notFoundState);
    useAuthStatusMock.mockReturnValue({ data: undefined, isLoading: true });
    render(<RootComponent />);
    expect(screen.queryByTestId('sidebar')).not.toBeInTheDocument();
    expect(screen.queryByTestId('not-found')).not.toBeInTheDocument();
    expect(screen.getByTestId('not-found-pending')).toHaveAttribute(
      'aria-busy',
      'true',
    );
  });

  // Offline, the query pauses: `isPending` stays true forever and the fetch never runs,
  // so waiting on it would leave a permanently blank page. `isLoading` is false while
  // paused, so we fall through and show the anonymous page instead of hanging.
  it('shows the anonymous page rather than hanging when the query is paused', () => {
    routerStateMock.mockReturnValue(notFoundState);
    useAuthStatusMock.mockReturnValue({
      data: undefined,
      isLoading: false,
      isPending: true,
      isPaused: true,
    });
    render(<RootComponent />);
    expect(screen.queryByTestId('not-found-pending')).not.toBeInTheDocument();
    expect(screen.getByTestId('not-found')).toHaveTextContent('anon');
  });

  // The root must ask for the anonymous variant ONLY on a 404: elsewhere it shares
  // the plain cache key with the sidebar instead of fetching /auth/status twice.
  it('requests the anonymous auth variant only on a not-found match', () => {
    routerStateMock.mockReturnValue(notFoundState);
    useAuthStatusMock.mockReturnValue({
      data: { isAuthenticated: false },
      isLoading: false,
    });
    render(<RootComponent />);
    expect(useAuthStatusMock).toHaveBeenCalledWith({ anonymousAllowed: true });

    vi.clearAllMocks();
    routerStateMock.mockReturnValue({
      matches: [{ status: 'success' }],
      location: { pathname: '/applications' },
    });
    useAuthStatusMock.mockReturnValue({
      data: { isAuthenticated: true },
      isLoading: false,
    });
    render(<RootComponent />);
    expect(useAuthStatusMock).toHaveBeenCalledWith({ anonymousAllowed: false });
  });

  it('shows the sidebar for an authed user', () => {
    routerStateMock.mockReturnValue(notFoundState);
    useAuthStatusMock.mockReturnValue({
      data: { isAuthenticated: true },
      isLoading: false,
    });
    render(<RootComponent />);
    expect(screen.getByTestId('sidebar')).toBeInTheDocument();
    expect(screen.getByTestId('not-found')).toHaveTextContent('authed');
    // The same shell as the app: Tali is there too.
    expect(screen.getByTestId('tali-panel')).toBeInTheDocument();
    expect(screen.getByTestId('sidebar')).toHaveAttribute(
      'data-ask-tali',
      'true',
    );
  });

  it('leaves a matched app route on the normal sidebar shell', () => {
    routerStateMock.mockReturnValue({
      matches: [{ status: 'success' }],
      location: { pathname: '/applications' },
    });
    useAuthStatusMock.mockReturnValue({
      data: { isAuthenticated: true },
      isLoading: false,
    });
    useAuthMock.mockReturnValue({ isAuthenticated: true });
    render(<RootComponent />);
    expect(screen.getByTestId('sidebar')).toBeInTheDocument();
    expect(screen.getByTestId('outlet')).toBeInTheDocument();
    expect(screen.queryByTestId('not-found')).not.toBeInTheDocument();
    expect(screen.getByTestId('tali-panel')).toBeInTheDocument();
    expect(screen.getByTestId('sidebar')).toHaveAttribute(
      'data-ask-tali',
      'true',
    );
  });

  // Chatting signed out would 401 and bounce to /login.
  it('offers no Tali on an app route while signed out', () => {
    routerStateMock.mockReturnValue({
      matches: [{ status: 'success' }],
      location: { pathname: '/applications' },
    });
    render(<RootComponent />);
    expect(screen.queryByTestId('tali-panel')).not.toBeInTheDocument();
    expect(screen.getByTestId('sidebar')).toHaveAttribute(
      'data-ask-tali',
      'false',
    );
  });

  // A broken in-app link: the 404 swaps the auth query's key and waits for it.
  // Waiting inside the same shell keeps Tali mounted, so its conversation and
  // the nav's state survive.
  it('keeps the shell and Tali from an app page to a 404 and back', () => {
    useAuthMock.mockReturnValue({ isAuthenticated: true });
    useAuthStatusMock.mockReturnValue({
      data: { isAuthenticated: true },
      isLoading: false,
    });
    routerStateMock.mockReturnValue({
      matches: [{ status: 'success' }],
      location: { pathname: '/applications' },
    });
    const { rerender } = render(<RootComponent />);
    const tali = screen.getByTestId('tali-panel');

    routerStateMock.mockReturnValue(notFoundState);
    useAuthStatusMock.mockReturnValue({ data: undefined, isLoading: true });
    rerender(<RootComponent />);
    expect(screen.getByTestId('not-found-pending')).toBeInTheDocument();
    expect(screen.getByTestId('tali-panel')).toBe(tali);

    useAuthStatusMock.mockReturnValue({
      data: { isAuthenticated: true },
      isLoading: false,
    });
    rerender(<RootComponent />);
    expect(screen.getByTestId('not-found')).toHaveTextContent('authed');
    expect(screen.getByTestId('tali-panel')).toBe(tali);

    routerStateMock.mockReturnValue({
      matches: [{ status: 'success' }],
      location: { pathname: '/applications' },
    });
    rerender(<RootComponent />);
    expect(screen.getByTestId('outlet')).toBeInTheDocument();
    expect(screen.getByTestId('tali-panel')).toBe(tali);
  });

  // Loaded straight on a 404, no guard has run: AuthContext says signed out
  // while the query says signed in. The root tells AuthContext, as guards do,
  // so the sidebar shows the signed-in nav beside "Ask Tali".
  it('signs AuthContext in when a 404 is loaded while signed in', () => {
    routerStateMock.mockReturnValue(notFoundState);
    useAuthStatusMock.mockReturnValue({
      data: { isAuthenticated: true },
      isLoading: false,
    });
    render(<RootComponent />);
    expect(emitAuthMock).toHaveBeenCalledWith(true);
  });

  it('leaves AuthContext alone on a 404 when it already agrees', () => {
    routerStateMock.mockReturnValue(notFoundState);
    useAuthStatusMock.mockReturnValue({
      data: { isAuthenticated: true },
      isLoading: false,
    });
    useAuthMock.mockReturnValue({ isAuthenticated: true });
    render(<RootComponent />);

    useAuthMock.mockReturnValue({ isAuthenticated: false });
    useAuthStatusMock.mockReturnValue({
      data: { isAuthenticated: false },
      isLoading: false,
    });
    render(<RootComponent />);
    expect(emitAuthMock).not.toHaveBeenCalled();
  });

  it.each(['/login', '/shared-note'])(
    'leaves %s on the public shell',
    (pathname) => {
      routerStateMock.mockReturnValue({
        matches: [{ status: 'success' }],
        location: { pathname },
      });
      useAuthStatusMock.mockReturnValue({
        data: { isAuthenticated: false },
        isLoading: false,
      });
      render(<RootComponent />);
      expect(screen.queryByTestId('sidebar')).not.toBeInTheDocument();
      expect(screen.getByTestId('outlet')).toBeInTheDocument();
      expect(screen.queryByTestId('not-found')).not.toBeInTheDocument();
    },
  );
});

describe('RootComponent page scroll', () => {
  const at = (pathname: string, key: string) =>
    routerStateMock.mockReturnValue({
      matches: [{ status: 'success' }],
      location: { pathname, state: { __TSR_key: key } },
    });
  const scrollMain = (top: number) => {
    const main = screen.getByRole('main');
    main.scrollTop = top;
    fireEvent.scroll(main);
  };

  beforeEach(() => {
    vi.clearAllMocks();
    useAuthStatusMock.mockReturnValue({
      data: { isAuthenticated: true },
      isLoading: false,
    });
    useAuthMock.mockReturnValue({ isAuthenticated: true });
  });

  it('opens a page at the top and finds its place again, through the interview too', () => {
    at('/applications/1/roadmap', 'roadmap');
    const { rerender } = render(<RootComponent />);
    scrollMain(600);

    at('/applications/1/simulations', 'interview');
    rerender(<RootComponent />);
    expect(screen.queryByTestId('sidebar')).not.toBeInTheDocument();
    expect(screen.getByRole('main').scrollTop).toBe(0);
    scrollMain(40);

    at('/applications/1/roadmap', 'roadmap');
    rerender(<RootComponent />);
    expect(screen.getByRole('main').scrollTop).toBe(600);

    at('/agenda', 'agenda');
    rerender(<RootComponent />);
    expect(screen.getByRole('main').scrollTop).toBe(0);
  });
});

describe('RootComponent with Tali open', () => {
  const appRoute = {
    matches: [{ status: 'success' }],
    location: { pathname: '/applications' },
  };
  // A viewport that can cross 1024 px (and 768 px, `phone`): `resize` fires
  // the change listeners.
  let wideNow = true;
  let phoneNow = false;
  const listeners = new Set<() => void>();
  const matchMediaAt = (wide: boolean, phone = false) => {
    wideNow = wide;
    phoneNow = phone;
    return vi.spyOn(window, 'matchMedia').mockImplementation(
      (query: string) =>
        ({
          get matches() {
            if (query.includes('min-width')) return wideNow;
            if (query.includes('48rem')) return phoneNow;
            return false;
          },
          media: query,
          addEventListener: (_: string, cb: () => void) => listeners.add(cb),
          removeEventListener: (_: string, cb: () => void) =>
            listeners.delete(cb),
        }) as unknown as MediaQueryList,
    );
  };
  const resize = (wide: boolean, phone = false) =>
    act(() => {
      wideNow = wide;
      phoneNow = phone;
      listeners.forEach((cb) => cb());
    });

  beforeEach(() => {
    routerStateMock.mockReturnValue(appRoute);
    useAuthMock.mockReturnValue({ isAuthenticated: true });
    useAuthStatusMock.mockReturnValue({
      data: { isAuthenticated: true },
      isLoading: false,
    });
  });
  afterEach(() => {
    // Close Tali while the router mock still answers: the shell re-renders.
    act(() => useTaliStore.setState({ isOpen: false }));
    vi.mocked(window.matchMedia).mockRestore?.();
  });

  const sidebar = () => screen.getByTestId('sidebar');
  const skipLink = () =>
    screen.getByRole('link', { name: 'Skip to content', hidden: true });
  const shell = () => sidebar().parentElement!;

  it('pushes the page, frames it and folds the nav, then restores the nav', () => {
    matchMediaAt(true);
    render(<RootComponent />);
    expect(sidebar()).toHaveAttribute('data-collapsed', 'false');
    expect(shell()).not.toHaveAttribute('data-tali');

    act(() => useTaliStore.getState().open());
    expect(shell()).toHaveAttribute('data-tali', 'open');
    expect(sidebar()).toHaveAttribute('data-collapsed', 'true');
    expect(sidebar()).toHaveAttribute('data-framed', 'true');
    expect(screen.getByRole('main')).toHaveClass('rounded-card');

    act(() => useTaliStore.getState().close());
    expect(sidebar()).toHaveAttribute('data-collapsed', 'false');
    expect(sidebar()).toHaveAttribute('data-framed', 'false');
  });

  it('keeps the nav as the user set it while Tali was open', () => {
    matchMediaAt(true);
    render(<RootComponent />);
    act(() => useTaliStore.getState().open());
    fireEvent.click(screen.getByRole('button', { name: 'toggle nav' }));
    expect(sidebar()).toHaveAttribute('data-collapsed', 'false');

    act(() => useTaliStore.getState().close());
    expect(sidebar()).toHaveAttribute('data-collapsed', 'false');
  });

  it('starts as the icon rail below 1024 px, and the user can unfold it', () => {
    matchMediaAt(false);
    render(<RootComponent />);
    expect(sidebar()).toHaveAttribute('data-collapsed', 'true');
    fireEvent.click(screen.getByRole('button', { name: 'toggle nav' }));
    expect(sidebar()).toHaveAttribute('data-collapsed', 'false');
  });

  it('folds the nav into its rail when the window narrows below 1024 px', () => {
    matchMediaAt(true);
    render(<RootComponent />);
    expect(sidebar()).toHaveAttribute('data-collapsed', 'false');
    resize(false);
    expect(sidebar()).toHaveAttribute('data-collapsed', 'true');
  });

  it('unfolds the nav again when the window widens past 1024 px', () => {
    matchMediaAt(true);
    render(<RootComponent />);
    resize(false);
    expect(sidebar()).toHaveAttribute('data-collapsed', 'true');
    resize(true);
    expect(sidebar()).toHaveAttribute('data-collapsed', 'false');
  });

  it('opens a nav that started as a rail once the window widens', () => {
    matchMediaAt(false);
    render(<RootComponent />);
    expect(sidebar()).toHaveAttribute('data-collapsed', 'true');
    resize(true);
    expect(sidebar()).toHaveAttribute('data-collapsed', 'false');
  });

  it('keeps a rail the user chose below 1024 px when the window widens', () => {
    matchMediaAt(true);
    render(<RootComponent />);
    resize(false);
    fireEvent.click(screen.getByRole('button', { name: 'toggle nav' }));
    fireEvent.click(screen.getByRole('button', { name: 'toggle nav' }));
    resize(true);
    expect(sidebar()).toHaveAttribute('data-collapsed', 'true');
  });

  // A phone turned sideways crosses 768 px: the page and Tali keep their
  // state (a half-filled form, a conversation) instead of mounting again.
  it('keeps the page and Tali mounted across 768 px', () => {
    matchMediaAt(false);
    render(<RootComponent />);
    const outlet = screen.getByTestId('outlet');
    const tali = screen.getByTestId('tali-panel');

    resize(false, true);
    expect(screen.getByTestId('mobile-tab-bar')).toBeInTheDocument();
    expect(screen.getByTestId('outlet')).toBe(outlet);
    expect(screen.getByTestId('tali-panel')).toBe(tali);

    resize(false, false);
    expect(screen.getByTestId('sidebar')).toBeInTheDocument();
    expect(screen.getByTestId('outlet')).toBe(outlet);
    expect(screen.getByTestId('tali-panel')).toBe(tali);
  });

  it('leaves the nav alone below 1024 px, and puts the page out of reach behind Tali', () => {
    matchMediaAt(false);
    render(<RootComponent />);
    act(() => useTaliStore.getState().open());
    expect(shell()).not.toHaveAttribute('data-tali');
    expect(sidebar()).toHaveAttribute('data-collapsed', 'true');
    expect(sidebar()).toHaveAttribute('data-inert', 'true');
    expect(screen.getByRole('main', { hidden: true })).toHaveAttribute('inert');
    expect(skipLink()).toHaveAttribute('inert');

    act(() => useTaliStore.getState().close());
    expect(skipLink()).not.toHaveAttribute('inert');
    expect(sidebar()).toHaveAttribute('data-inert', 'false');
    expect(screen.getByRole('main')).not.toHaveAttribute('inert');
  });

  it('follows the viewport across 1024 px while Tali is open', () => {
    matchMediaAt(true);
    render(<RootComponent />);
    act(() => useTaliStore.getState().open());
    expect(sidebar()).toHaveAttribute('data-collapsed', 'true');

    resize(false);
    expect(shell()).not.toHaveAttribute('data-tali');
    // Below 1024 px the rail wins over the nav's state from before Tali.
    expect(sidebar()).toHaveAttribute('data-collapsed', 'true');

    resize(true);
    expect(shell()).toHaveAttribute('data-tali', 'open');
    expect(sidebar()).toHaveAttribute('data-collapsed', 'true');
  });
});

describe('RootComponent on a phone (backlog M1)', () => {
  beforeEach(() => {
    routerStateMock.mockReturnValue({
      matches: [{ status: 'success' }],
      location: { pathname: '/applications' },
    });
    useAuthMock.mockReturnValue({ isAuthenticated: true });
    useAuthStatusMock.mockReturnValue({
      data: { isAuthenticated: true },
      isLoading: false,
    });
    vi.spyOn(window, 'matchMedia').mockImplementation(
      (query: string) =>
        ({
          matches: !query.includes('min-width'),
          media: query,
          addEventListener: () => {},
          removeEventListener: () => {},
        }) as unknown as MediaQueryList,
    );
  });
  afterEach(() => {
    act(() => useTaliStore.setState({ isOpen: false }));
    vi.mocked(window.matchMedia).mockRestore?.();
  });

  it('swaps the sidebar for a top bar and a bottom tab bar with Tali', () => {
    render(<RootComponent />);
    expect(
      screen.getByRole('link', { name: 'Skip to content' }).nextElementSibling,
    ).toBe(screen.getByTestId('mobile-top-bar'));
    expect(screen.queryByTestId('sidebar')).not.toBeInTheDocument();
    expect(screen.getByTestId('mobile-top-bar')).toBeInTheDocument();
    expect(screen.getByTestId('mobile-tab-bar')).toHaveAttribute(
      'data-with-tali',
      'true',
    );
    expect(screen.getByTestId('outlet')).toBeInTheDocument();
    expect(screen.getByTestId('tali-panel')).toBeInTheDocument();
    // The application tabs only show inside an application.
    expect(screen.queryByTestId('application-tabs')).not.toBeInTheDocument();
  });

  it('opens a page at the top and finds its place again', () => {
    const at = (pathname: string, key: string) =>
      routerStateMock.mockReturnValue({
        matches: [{ status: 'success' }],
        location: { pathname, state: { __TSR_key: key } },
      });
    at('/applications', 'phone-list');
    const { rerender } = render(<RootComponent />);
    const main = screen.getByRole('main');
    main.scrollTop = 600;
    fireEvent.scroll(main);

    at('/agenda', 'phone-agenda');
    rerender(<RootComponent />);
    expect(screen.getByRole('main').scrollTop).toBe(0);

    at('/applications', 'phone-list');
    rerender(<RootComponent />);
    expect(screen.getByRole('main').scrollTop).toBe(600);
  });

  it('puts the page out of reach while Tali covers it', () => {
    render(<RootComponent />);
    act(() => useTaliStore.getState().open());
    expect(screen.getByRole('main', { hidden: true })).toHaveAttribute('inert');
  });
});

describe('RootComponent in French', () => {
  // setupTests pins English for every other test.
  afterEach(async () => {
    await act(() => i18next.changeLanguage('en'));
    localStorage.clear();
  });

  it('labels the pending not-found shell in French', async () => {
    await act(() => changeLanguage('fr'));
    routerStateMock.mockReturnValue(notFoundState);
    useAuthStatusMock.mockReturnValue({ data: undefined, isLoading: true });
    render(<RootComponent />);
    expect(screen.getByTestId('not-found-pending')).toHaveAccessibleName(
      'Chargement',
    );
  });

  it('gives the whole window to the interview: no nav, no Tali', () => {
    routerStateMock.mockReturnValue({
      matches: [{ status: 'success' }],
      location: { pathname: '/applications/a1/simulations' },
    });
    render(<RootComponent />);
    expect(screen.getByTestId('outlet')).toBeInTheDocument();
    expect(screen.queryByTestId('sidebar')).not.toBeInTheDocument();
    expect(screen.queryByTestId('tali-panel')).not.toBeInTheDocument();
    // No menu, so nothing to skip.
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
  });
});
