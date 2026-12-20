import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { RootNavigation } from './RootNavigation';

const { state } = vi.hoisted(() => ({
  state: { pathname: '/applications', contextType: 'root' },
}));

vi.mock('@tanstack/react-router', () => ({
  Link: ({ to, children, ...rest }: any) => (
    <a href={to} {...rest}>
      {children}
    </a>
  ),
  useRouterState: () => ({ location: { pathname: state.pathname } }),
}));

vi.mock('@/contexts/NavigationContext', () => ({
  useNavigation: () => ({ contextType: state.contextType }),
}));

const applicationsIcon = () =>
  screen.getByRole('link', { name: 'Applications' }).querySelector('svg');

// Backlog G1: one filled accent icon marks the page you are on.
describe('RootNavigation', () => {
  it('fills the Applications icon on the applications list', () => {
    state.pathname = '/applications';
    state.contextType = 'root';
    render(<RootNavigation />);

    expect(applicationsIcon()).toHaveClass('text-accent');
  });

  // Inside an application the sub-page (Roadmap…) is the current page and is
  // filled in the application menu; Applications keeps only its pill.
  it('keeps the Applications icon outline inside an application', () => {
    state.pathname = '/applications/app-1/roadmap';
    state.contextType = 'application';
    render(<RootNavigation />);

    const link = screen.getByRole('link', { name: 'Applications' });
    expect(link).toHaveClass('bg-surface-sidebar-active');
    expect(applicationsIcon()).not.toHaveClass('text-accent');
  });
});
