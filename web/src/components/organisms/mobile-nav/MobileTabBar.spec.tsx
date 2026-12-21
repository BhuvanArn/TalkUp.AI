import useTabBarActionStore from '@/stores/useTabBarActionStore';
import useTaliStore from '@/stores/useTaliStore';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { MobileTabBar } from './MobileTabBar';

const { state } = vi.hoisted(() => ({
  state: {
    pathname: '/applications',
    contextType: 'root',
    isAuthenticated: true,
  },
}));

vi.mock('@tanstack/react-router', () => ({
  Link: ({ to, children, ...rest }: any) => (
    <a href={to} {...rest}>
      {children}
    </a>
  ),
  useRouterState: ({ select }: any) =>
    select({ location: { pathname: state.pathname } }),
}));

vi.mock('@/contexts/NavigationContext', () => ({
  useNavigation: () => ({ contextType: state.contextType }),
}));

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({ isAuthenticated: state.isAuthenticated }),
}));

const names = () =>
  screen.getAllByRole('listitem').map((item) => item.textContent?.trim() ?? '');

// Backlog M1: the sections under the thumb, then Tali.
describe('MobileTabBar', () => {
  afterEach(() => {
    act(() => useTaliStore.setState({ isOpen: false }));
    act(() => useTabBarActionStore.setState({ action: null }));
    state.pathname = '/applications';
    state.contextType = 'root';
    state.isAuthenticated = true;
  });

  it('lists the sections, then Tali, with no new-application tab', () => {
    render(<MobileTabBar withTali />);
    expect(
      screen.getByRole('navigation', { name: 'Main navigation' }),
    ).toBeInTheDocument();
    expect(names()).toEqual(['Applications', 'Agenda', 'Notes', 'Tali']);
  });

  it('marks the current section, also from a page it stands for', () => {
    state.pathname = '/cv-analysis';
    render(<MobileTabBar withTali />);
    const applications = screen.getByRole('link', { name: 'Applications' });
    expect(applications).toHaveAttribute('aria-current', 'page');
    expect(applications).toHaveClass('text-active');
    expect(screen.getByRole('link', { name: 'Agenda' })).not.toHaveAttribute(
      'aria-current',
    );
  });

  it('shows the action a page lends it, astride the bar', () => {
    render(<MobileTabBar withTali />);
    expect(
      screen.queryByRole('link', { name: 'Add a job offer' }),
    ).not.toBeInTheDocument();
    act(() =>
      useTabBarActionStore
        .getState()
        .setAction({ to: '/cv-analysis', label: 'Add a job offer' }),
    );
    expect(
      screen.getByRole('link', { name: 'Add a job offer' }),
    ).toHaveAttribute('href', '/cv-analysis');
    // Not a tab: the four sections stay the list.
    expect(names()).toEqual(['Applications', 'Agenda', 'Notes', 'Tali']);
  });

  it('opens and closes Tali', () => {
    render(<MobileTabBar withTali />);
    const tali = screen.getByRole('button', { name: 'Tali' });
    expect(tali).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(tali);
    expect(useTaliStore.getState().isOpen).toBe(true);
    expect(tali).toHaveAttribute('aria-expanded', 'true');
  });

  it('shows the organization sections in the organization view', () => {
    state.contextType = 'organization';
    state.pathname = '/organization/members';
    render(<MobileTabBar withTali />);
    expect(names()).toEqual(['Members', 'Invites', 'Settings', 'Tali']);
  });

  it('offers no Tali when it is not available', () => {
    render(<MobileTabBar withTali={false} />);
    expect(
      screen.queryByRole('button', { name: 'Tali' }),
    ).not.toBeInTheDocument();
  });
});
