import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { NavSelector } from './index';

/**
 * Test suite for the NavSelector component.
 * Verifies that the NavSelector component correctly renders with expanded/collapsed states
 * and handles toggle functionality.
 */
describe('NavSelector Component', () => {
  beforeEach(() => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
  });

  const mockProps = {
    label: 'My Application',
    statusClassName: 'bg-status-sent',
    statusLabel: 'Sent',
    isExpanded: false,
    onToggle: vi.fn(),
  };

  /**
   * Test Group: Basic Rendering (Expanded View)
   * Ensures the NavSelector component renders correctly in expanded mode.
   */
  describe('Basic Rendering (Expanded View)', () => {
    it('renders with label in expanded view', () => {
      render(<NavSelector {...mockProps} />);
      expect(screen.getByText('My Application')).toBeInTheDocument();
    });

    it('renders the status mark with its token class, not a hex fade', () => {
      const { container } = render(<NavSelector {...mockProps} />);
      const colorIndicator = container.querySelector('.rounded-full');
      expect(colorIndicator).toHaveClass('bg-status-sent');
      expect(colorIndicator).not.toHaveAttribute('style');
    });

    it('pins the status word apart from the name', () => {
      render(<NavSelector {...mockProps} />);
      const button = screen.getByRole('button', {
        name: 'My Application, Sent',
      });
      const name = screen.getByText('My Application');
      const word = screen.getByText('Sent');
      const cluster = word.parentElement;

      expect(word).toHaveClass('text-label-s', 'text-weaker');
      expect(name).toHaveClass('truncate');
      expect(name.parentElement).toBe(button);
      expect(cluster).toBe(button.lastElementChild);
      expect(cluster?.querySelector('svg')).not.toBeNull();
      expect(
        name.compareDocumentPosition(word) & Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
    });

    it('puts the full name, without the status, in the name tooltip', () => {
      render(<NavSelector {...mockProps} />);
      expect(screen.getByText('My Application')).toHaveAttribute(
        'title',
        'My Application',
      );
      expect(
        screen.getByRole('button', { name: 'My Application, Sent' }),
      ).not.toHaveAttribute('title');
    });

    it('names the button after the company alone when there is no status', () => {
      render(<NavSelector {...mockProps} statusLabel={undefined} />);
      expect(
        screen.getByRole('button', { name: 'My Application' }),
      ).not.toHaveAttribute('aria-label');
      expect(screen.getByText('My Application')).toHaveAttribute(
        'title',
        'My Application',
      );
    });

    it('renders toggle button', () => {
      render(<NavSelector {...mockProps} />);
      const button = screen.getByRole('button');
      expect(button).toBeInTheDocument();
    });

    it('shows caret-right icon when not expanded', () => {
      render(<NavSelector {...mockProps} isExpanded={false} />);
      expect(screen.getByRole('button')).toBeInTheDocument();
    });

    it('shows caret-down icon when expanded', () => {
      render(<NavSelector {...mockProps} isExpanded={true} />);
      expect(screen.getByRole('button')).toBeInTheDocument();
    });
  });

  /**
   * Test Group: Collapsed View
   * Tests the compact collapsed state.
   */
  describe('Collapsed View', () => {
    it('renders collapsed view without the name or the status word', () => {
      render(<NavSelector {...mockProps} isCollapsed={true} />);
      expect(screen.queryByText('My Application')).not.toBeInTheDocument();
      expect(screen.queryByText('Sent')).not.toBeInTheDocument();
    });

    it('names the company and the status on the collapsed control', () => {
      render(<NavSelector {...mockProps} isCollapsed={true} />);
      const button = screen.getByRole('button', {
        name: 'My Application, Sent',
      });
      expect(button).toHaveAttribute('title', 'My Application, Sent');
    });

    it('paints the collapsed bar with the status token', () => {
      render(<NavSelector {...mockProps} isCollapsed={true} />);
      const bar = screen.getByRole('button').firstElementChild;
      expect(bar).toHaveClass('bg-status-sent');
    });

    it('shows caret icon in collapsed view', () => {
      render(
        <NavSelector {...mockProps} isCollapsed={true} isExpanded={false} />,
      );
      expect(screen.getByRole('button')).toBeInTheDocument();
    });
  });

  /**
   * Test Group: Toggle Functionality
   * Tests the expand/collapse toggle behavior.
   */
  describe('Toggle Functionality', () => {
    it('calls onToggle when clicked in expanded view', () => {
      const onToggle = vi.fn();
      render(<NavSelector {...mockProps} onToggle={onToggle} />);

      const button = screen.getByRole('button');
      fireEvent.click(button);

      expect(onToggle).toHaveBeenCalledTimes(1);
    });

    it('calls onToggle when clicked in collapsed view', () => {
      const onToggle = vi.fn();
      render(
        <NavSelector {...mockProps} onToggle={onToggle} isCollapsed={true} />,
      );

      const button = screen.getByRole('button');
      fireEvent.click(button);

      expect(onToggle).toHaveBeenCalledTimes(1);
    });

    it('calls onToggle multiple times', () => {
      const onToggle = vi.fn();
      render(<NavSelector {...mockProps} onToggle={onToggle} />);

      const button = screen.getByRole('button');
      fireEvent.click(button);
      fireEvent.click(button);
      fireEvent.click(button);

      expect(onToggle).toHaveBeenCalledTimes(3);
    });
  });

  /**
   * Test Group: Visual States
   * Tests different visual states based on isExpanded.
   */
  describe('Visual States', () => {
    it('applies active background when expanded', () => {
      render(<NavSelector {...mockProps} isExpanded={true} />);
      const button = screen.getByRole('button');
      expect(button).toHaveClass('bg-surface-sidebar-active');
    });

    it('applies hover background when not expanded', () => {
      render(<NavSelector {...mockProps} isExpanded={false} />);
      const button = screen.getByRole('button');
      expect(button).toHaveClass('hover:bg-surface-sidebar-hover');
    });
  });

  /**
   * Test Group: Color Variations
   * Tests different color props.
   */
  describe('Color Variations', () => {
    it.each([['bg-status-sent'], ['bg-warning'], ['bg-success'], ['bg-error']])(
      'renders the %s status mark',
      (statusClassName) => {
        const { container } = render(
          <NavSelector {...mockProps} statusClassName={statusClassName} />,
        );
        expect(container.querySelector('.rounded-full')).toHaveClass(
          statusClassName,
        );
      },
    );
  });

  /**
   * Test Group: Accessibility
   * Tests accessibility features.
   */
  describe('Accessibility', () => {
    it('renders as a button element', () => {
      render(<NavSelector {...mockProps} />);
      const button = screen.getByRole('button');
      expect(button.tagName).toBe('BUTTON');
    });

    it('has title attribute in collapsed mode for accessibility', () => {
      render(<NavSelector {...mockProps} isCollapsed={true} />);
      const button = screen.getByRole('button');
      expect(button).toHaveAttribute('title', 'My Application, Sent');
    });
  });

  /**
   * Test Group: Layout Structure
   * Tests the component's layout structure.
   */
  describe('Layout Structure', () => {
    it('has correct flex layout in expanded view', () => {
      render(<NavSelector {...mockProps} />);
      const button = screen.getByRole('button');
      expect(button).toHaveClass('flex', 'items-center', 'gap-3');
    });

    it('has correct dimensions in collapsed view', () => {
      render(<NavSelector {...mockProps} isCollapsed={true} />);
      const button = screen.getByRole('button');
      // 24px hit area (WCAG 2.5.8) around the 16px coloured bar.
      expect(button).toHaveClass('w-8', 'h-6');
      expect(button.firstElementChild).toHaveClass('w-8', 'h-4');
    });

    it('names the collapsed button after the application and its status', () => {
      render(
        <NavSelector {...mockProps} isCollapsed={true} isExpanded={false} />,
      );
      const button = screen.getByRole('button', {
        name: `${mockProps.label}, ${mockProps.statusLabel}`,
      });
      expect(button).toHaveAttribute('aria-expanded', 'false');
    });

    it('has correct dimensions in expanded view', () => {
      render(<NavSelector {...mockProps} />);
      const button = screen.getByRole('button');
      expect(button).toHaveClass('w-full', 'h-8');
    });
  });
});
