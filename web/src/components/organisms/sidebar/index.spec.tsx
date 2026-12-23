import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import Sidebar from './index';

vi.mock('@tanstack/react-router', () => ({
  Link: ({ children, to, ...rest }: any) => (
    <a href={to} {...rest}>
      {children}
    </a>
  ),
}));

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({ isAuthenticated: true }),
}));

vi.mock('@/contexts/NavigationContext', () => ({
  useNavigation: () => ({ isLoading: false, contextType: 'root' }),
}));

vi.mock('@/hooks/organization/useServices', () => ({
  useGetMyOrganization: () => ({ data: undefined }),
}));

// The navigations and the profile control read the router and the user:
// stand-ins keep this spec on what the sidebar itself decides.
vi.mock('./NewsBanner', () => ({ NewsBanner: () => 'News' }));
vi.mock('./RootNavigation', () => ({ RootNavigation: () => null }));
vi.mock('./ContextNavigation', () => ({ ContextNavigation: () => null }));
vi.mock('./PublicNavigation', () => ({ PublicNavigation: () => null }));
vi.mock('./OrgViewFlip', () => ({ OrgViewFlip: () => null }));
vi.mock('@/components/molecules/user-profile-switcher', () => ({
  UserProfileSwitcher: () => null,
}));

describe('Sidebar', () => {
  // "Ask Tali" only where the shell mounts Tali's panel: elsewhere it would
  // open nothing.
  it('offers "Ask Tali" only with askTali', () => {
    const { rerender } = render(
      <Sidebar isCollapsed={false} setIsCollapsed={vi.fn()} />,
    );
    expect(
      screen.queryByRole('button', { name: 'Ask Tali' }),
    ).not.toBeInTheDocument();

    rerender(<Sidebar isCollapsed={false} setIsCollapsed={vi.fn()} askTali />);
    expect(
      screen.getByRole('button', { name: 'Ask Tali' }),
    ).toBeInTheDocument();
  });

  it('shows the news in the open sidebar, not in its rail', () => {
    const { rerender } = render(
      <Sidebar isCollapsed={false} setIsCollapsed={vi.fn()} />,
    );
    expect(screen.getByText('News')).toBeInTheDocument();
    rerender(<Sidebar isCollapsed setIsCollapsed={vi.fn()} />);
    expect(screen.queryByText('News')).toBeNull();
  });

  // Integrations moved to Settings (backlog G1): the nav keeps only pages.
  it('has no "Link Integrations" row', () => {
    render(<Sidebar isCollapsed={false} setIsCollapsed={vi.fn()} />);

    expect(screen.queryByText('Link Integrations')).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /integration/i }),
    ).not.toBeInTheDocument();
  });
});
