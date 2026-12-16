import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { UserProfileSwitcher } from './index';

vi.mock('@tanstack/react-router', () => ({
  Link: ({ children, to, ...rest }: any) => (
    <a href={to} {...rest}>
      {children}
    </a>
  ),
}));

vi.mock('@tanstack/react-query', () => ({
  useQuery: () => ({
    data: {
      username: 'camille',
      email: 'camille@talkup.ai',
      firstName: 'Camille',
      lastName: 'Martin',
    },
  }),
}));

vi.mock('@/hooks/auth/useLogout', () => ({
  useLogout: () => ({ logout: vi.fn() }),
}));

vi.mock('@/contexts/ThemeContext', () => ({
  useTheme: () => ({ theme: 'light', toggleTheme: vi.fn() }),
}));

describe('UserProfileSwitcher', () => {
  // Issue 283: testers find the build they run at the end of the account menu.
  it('ends the account menu with the app version', () => {
    render(<UserProfileSwitcher isCollapsed={false} />);
    fireEvent.click(
      screen.getByRole('button', { name: 'Open account menu, Camille Martin' }),
    );

    const items = within(screen.getByRole('menu')).getAllByRole('menuitem');
    expect(items.at(-1)).toHaveAccessibleName(/^Version /);
  });
});
