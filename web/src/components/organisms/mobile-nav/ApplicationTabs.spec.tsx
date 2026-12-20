import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { ApplicationTabs } from './ApplicationTabs';

const { state } = vi.hoisted(() => ({
  state: {
    pathname: '/applications/app-1/analytics',
    applicationId: 'app-1' as string | undefined,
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
  useNavigation: () => ({
    contextType: 'application',
    contextData: { applicationId: state.applicationId },
  }),
}));

// Backlog M1: an application's pages as tabs under the phone's top bar.
describe('ApplicationTabs', () => {
  it("links the application's pages and marks the current one", () => {
    render(<ApplicationTabs />);
    const links = screen.getAllByRole('link');
    expect(links.map((link) => link.getAttribute('href'))).toEqual([
      '/applications/app-1/roadmap',
      '/applications/app-1/simulations',
      '/applications/app-1/analytics',
    ]);
    expect(screen.getByRole('link', { name: 'Analytics' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(screen.getByRole('link', { name: 'Roadmap' })).not.toHaveAttribute(
      'aria-current',
    );
  });

  it('renders nothing before the application is known', () => {
    state.applicationId = undefined;
    const { container } = render(<ApplicationTabs />);
    expect(container).toBeEmptyDOMElement();
    state.applicationId = 'app-1';
  });
});
