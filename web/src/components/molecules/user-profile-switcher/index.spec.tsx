import NotificationBanner from '@/components/molecules/notification-banner';
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { useState } from 'react';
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

/** A banner that leaves once closed, like the nav's "New" one. */
const Banner = () => {
  const [open, setOpen] = useState(true);
  return open ? (
    <NotificationBanner
      badge="New"
      title="News"
      description="Something new"
      ctaText="See"
      onCtaClick={vi.fn()}
      onDismiss={() => setOpen(false)}
    />
  ) : null;
};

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

  it('gives the focus back to the account button when logging out is cancelled', () => {
    render(<UserProfileSwitcher isCollapsed={false} />);
    const account = screen.getByRole('button', {
      name: 'Open account menu, Camille Martin',
    });
    fireEvent.click(account);
    fireEvent.click(screen.getByRole('menuitem', { name: 'Log out' }));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(account).toHaveFocus();
  });

  // Backlog M1: the rail's avatar opens the menu too, now that 768–1023 px
  // starts on the rail.
  it('opens the menu from the avatar in the icon rail', () => {
    render(<UserProfileSwitcher isCollapsed />);
    fireEvent.click(
      screen.getByRole('button', { name: 'Open account menu, Camille Martin' }),
    );
    expect(screen.getByRole('menu')).toBeInTheDocument();
  });

  // Backlog M1: on a phone the avatar sits in the top bar; the menu opens
  // below it and also holds what the sidebar showed besides navigation.
  it('opens below the top bar with extra content above the items', () => {
    render(
      <UserProfileSwitcher
        isCollapsed={false}
        placement="down"
        menuTop={<button type="button">Org view</button>}
      />,
    );
    const avatar = screen.getByRole('button', {
      name: 'Open account menu, Camille Martin',
    });
    expect(avatar).toHaveClass('size-11');
    fireEvent.click(avatar);

    const menu = screen.getByRole('menu');
    expect(menu.parentElement?.parentElement).toHaveClass('top-full');
    // The extra content sits outside the menu, so it keeps its own roles.
    expect(
      within(menu).queryByRole('button', { name: 'Org view' }),
    ).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Org view' }));
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });

  it('stays open when a banner in it is closed', async () => {
    render(
      <UserProfileSwitcher
        isCollapsed={false}
        placement="down"
        menuTop={<Banner />}
      />,
    );
    fireEvent.click(
      screen.getByRole('button', { name: 'Open account menu, Camille Martin' }),
    );
    const dismiss = screen.getByRole('button', {
      name: 'Dismiss notification',
    });
    dismiss.focus();
    fireEvent.click(dismiss);
    expect(dismiss).not.toBeInTheDocument();
    // Truly empty, so CSS (`empty:`) hides the area and its separator.
    expect(
      screen.getByRole('menu').parentElement?.firstElementChild,
    ).toBeEmptyDOMElement();
    expect(screen.getByRole('menu')).toBeInTheDocument();
    // The banner leaves: focus goes to the first item, not to the page.
    await waitFor(() =>
      expect(screen.getAllByRole('menuitem')[0]).toHaveFocus(),
    );
  });
});
