import { render, screen } from '@testing-library/react';
import { renderToStaticMarkup } from 'react-dom/server';
import { PiNote, PiNoteFill } from 'react-icons/pi';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import NavLink from './index';

vi.mock('@tanstack/react-router', () => ({
  Link: ({ to, children, ...rest }: any) => (
    <a href={typeof to === 'string' ? to : '#'} {...rest}>
      {children}
    </a>
  ),
}));

describe('NavLink', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders a single link (no nested button) that forwards `to` as href', () => {
    render(<NavLink to="/register" label="Dashboard" />);

    const anchor = screen.getByRole('link', { name: 'Dashboard' });
    expect(anchor).toHaveAttribute('href', '/register');
    expect(anchor).toHaveClass('w-full');
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('keeps its label as its name in the icon rail', () => {
    render(<NavLink to="/notes" label="Notes" icon="notes" isCollapsed />);

    expect(screen.getByRole('link', { name: 'Notes' })).toBeInTheDocument();
    expect(screen.queryByText('Notes')).not.toBeInTheDocument();
  });

  it('shows an accent focus ring on keyboard focus', () => {
    render(<NavLink to="/home" label="Home" />);

    expect(screen.getByRole('link', { name: 'Home' })).toHaveClass(
      'focus-ring',
    );
  });

  it('renders an icon when `icon` prop is provided', () => {
    render(<NavLink to="/home" label="Home" icon="profile" />);

    const svg = document.querySelector('svg');
    expect(svg).toBeInTheDocument();
  });

  it('forwards iconProps to the Icon component', () => {
    render(
      <NavLink
        to="/home"
        label="Home"
        icon="profile"
        iconProps={{ 'data-testid': 'nav-icon' } as any}
      />,
    );

    const icon = screen.getByTestId('nav-icon');
    expect(icon).toBeInTheDocument();
  });
  // Backlog G1: the page you are on shows its icon filled, in accent; the
  // others stay outline.
  const pathOf = (markup: string) =>
    new DOMParser()
      .parseFromString(markup, 'image/svg+xml')
      .querySelector('path')
      ?.getAttribute('d');

  it('fills the icon in accent when active', () => {
    render(<NavLink to="/notes" label="Notes" icon="notes" isActive />);

    const svg = screen
      .getByRole('link', { name: 'Notes' })
      .querySelector('svg');
    expect(svg).toHaveClass('text-accent');
    expect(svg?.querySelector('path')?.getAttribute('d')).toBe(
      pathOf(renderToStaticMarkup(<PiNoteFill />)),
    );
  });

  it('keeps the outline icon when inactive', () => {
    render(<NavLink to="/notes" label="Notes" icon="notes" />);

    const svg = screen
      .getByRole('link', { name: 'Notes' })
      .querySelector('svg');
    expect(svg).not.toHaveClass('text-accent');
    expect(svg?.querySelector('path')?.getAttribute('d')).toBe(
      pathOf(renderToStaticMarkup(<PiNote />)),
    );
  });

  it('fills the active icon in the icon rail too', () => {
    render(
      <NavLink to="/notes" label="Notes" icon="notes" isActive isCollapsed />,
    );

    const svg = screen
      .getByRole('link', { name: 'Notes' })
      .querySelector('svg');
    expect(svg).toHaveClass('text-accent');
    expect(svg?.querySelector('path')?.getAttribute('d')).toBe(
      pathOf(renderToStaticMarkup(<PiNoteFill />)),
    );
  });

  // The section holding the current sub-page keeps its pill, not the icon.
  it('keeps the pill but not the filled icon when fillActiveIcon is false', () => {
    render(
      <NavLink
        to="/notes"
        label="Notes"
        icon="notes"
        isActive
        fillActiveIcon={false}
      />,
    );

    const link = screen.getByRole('link', { name: 'Notes' });
    expect(link).toHaveClass('bg-surface-sidebar-active');
    expect(link.querySelector('svg')).not.toHaveClass('text-accent');
    expect(link.querySelector('path')?.getAttribute('d')).toBe(
      pathOf(renderToStaticMarkup(<PiNote />)),
    );
  });
});
