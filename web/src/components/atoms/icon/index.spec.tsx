import { render, screen } from '@testing-library/react';
import React from 'react';
import { FcGoogle } from 'react-icons/fc';
import * as phosphor from 'react-icons/pi';
import { PiBookmarkSimpleFill, PiCalendarFill, PiUser } from 'react-icons/pi';
import { describe, expect, it, vi } from 'vitest';

import { filledIconMap, iconMap } from './icon-map';
import { Icon } from './index';

/**
 * Test suite for the Icon component.
 * Ensures correct rendering, props handling, class application, and error handling.
 */
describe('Icon', () => {
  /**
   * Test Group: Basic Rendering
   */
  describe('Basic Rendering', () => {
    it('renders icon with string name', () => {
      render(<Icon icon="profile" />);
      const svg = document.querySelector('svg');
      expect(svg).toBeInTheDocument();
    });

    it('renders icon with React component', () => {
      render(<Icon icon={PiUser} />);
      const svg = document.querySelector('svg');
      expect(svg).toBeInTheDocument();
    });

    it('forwards ref to svg element', () => {
      const ref = React.createRef<SVGSVGElement>();
      render(<Icon icon="profile" ref={ref} />);
      expect(ref.current).toBeInstanceOf(SVGSVGElement);
    });

    it('applies default size and color when not provided', () => {
      render(<Icon icon="profile" />);
      const svg = document.querySelector('svg');
      expect(svg).toHaveClass('w-5');
      expect(svg).toHaveClass('h-5');
      expect(svg).toHaveClass('text-inherit');
    });
  });

  /**
   * Test Group: Size Variants
   */
  describe('Size Variants', () => {
    const sizeClassMap = {
      xs: { width: 'w-3', height: 'h-3' },
      sm: { width: 'w-4', height: 'h-4' },
      md: { width: 'w-5', height: 'h-5' },
      lg: { width: 'w-6', height: 'h-6' },
      xl: { width: 'w-8', height: 'h-8' },
    } as const;

    (['xs', 'sm', 'md', 'lg', 'xl'] as const).forEach((size) => {
      it(`applies correct classes for size: ${size}`, () => {
        render(<Icon icon="profile" size={size} />);
        const svg = document.querySelector('svg');
        const classes = sizeClassMap[size];

        expect(svg).toHaveClass(classes.width);
        expect(svg).toHaveClass(classes.height);
      });
    });
  });

  /**
   * Test Group: Color Variants
   */
  describe('Color Variants', () => {
    const colorClassMap = {
      primary: 'text-primary',
      accent: 'text-accent',
      black: 'text-black',
      white: 'text-white',
      success: 'text-success',
      warning: 'text-warning',
      neutral: 'text-neutral',
      error: 'text-error',
      inherit: 'text-inherit',
    } as const;

    (
      [
        'primary',
        'accent',
        'black',
        'white',
        'success',
        'warning',
        'neutral',
        'error',
        'inherit',
      ] as const
    ).forEach((color) => {
      it(`applies correct class for color: ${color}`, () => {
        render(<Icon icon="profile" color={color} />);
        const svg = document.querySelector('svg');
        expect(svg).toHaveClass(colorClassMap[color]);
      });
    });
  });

  /**
   * Test Group: Icon Map Integration
   */
  describe('Icon Map Integration', () => {
    const sampleIcons = [
      'home',
      'profile',
      'pencil',
      'search',
      'trash',
      'plus',
      'minus',
      'check',
      'times',
      'roadmap',
      'settings',
    ] as const;

    sampleIcons.forEach((iconName) => {
      it(`renders ${iconName} icon from icon map`, () => {
        render(<Icon icon={iconName} />);
        const svg = document.querySelector('svg');
        expect(svg).toBeInTheDocument();
      });
    });
  });

  /**
   * Test Group: Props and className
   */
  describe('Props and className', () => {
    it('applies custom className', () => {
      render(<Icon icon="profile" className="custom-class" />);
      const svg = document.querySelector('svg');
      expect(svg).toHaveClass('custom-class');
    });

    it('forwards additional SVG attributes', () => {
      render(
        <Icon
          icon="profile"
          data-testid="icon-test"
          aria-label="profile-icon"
        />,
      );
      const icon = screen.getByTestId('icon-test');
      expect(icon).toHaveAttribute('aria-label', 'profile-icon');
    });

    it('merges custom className with default classes', () => {
      render(<Icon icon="profile" className="rotate-90" />);
      const svg = document.querySelector('svg');

      expect(svg).toHaveClass('rotate-90');
      expect(svg).toHaveClass('w-5');
      expect(svg).toHaveClass('h-5');
      expect(svg).toHaveClass('text-inherit');
    });
  });

  /**
   * Test Group: Error Handling
   */
  describe('Error Handling', () => {
    let consoleSpy: ReturnType<typeof vi.spyOn>;

    beforeEach(() => {
      consoleSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    });

    afterEach(() => {
      consoleSpy.mockRestore();
    });

    it('returns null for non-existent icon name', () => {
      const { container } = render(<Icon icon={'non-existent-icon' as any} />);
      expect(container.firstChild).toBeNull();
    });

    it('logs warning for non-existent icon name', () => {
      render(<Icon icon={'non-existent-icon' as any} />);
      expect(consoleSpy).toHaveBeenCalledWith(
        'Icon "non-existent-icon" not found in icon map',
      );
    });

    it('handles undefined icon gracefully', () => {
      const { container } = render(<Icon icon={undefined as any} />);
      expect(container.firstChild).toBeNull();
    });
  });

  /**
   * Test Group: Combined Variants
   */
  describe('Combined Variants', () => {
    it('applies both size and color classes correctly', () => {
      render(<Icon icon="profile" size="lg" color="primary" />);
      const svg = document.querySelector('svg');

      expect(svg).toHaveClass('w-6');
      expect(svg).toHaveClass('h-6');
      expect(svg).toHaveClass('text-primary');
    });

    it('combines all props: size, color, and className', () => {
      render(
        <Icon
          icon="bookmark"
          size="xl"
          color="error"
          className="hover:scale-110"
        />,
      );
      const svg = document.querySelector('svg');

      expect(svg).toHaveClass('w-8');
      expect(svg).toHaveClass('h-8');
      expect(svg).toHaveClass('text-error');
      expect(svg).toHaveClass('hover:scale-110');
    });
  });

  /**
   * Test Group: Edge Cases
   */
  describe('Edge Cases', () => {
    it('handles hyphenated icon names', () => {
      render(<Icon icon="arrow-left" />);
      const svg = document.querySelector('svg');
      expect(svg).toBeInTheDocument();
    });

    it('handles icons with special characters in names', () => {
      render(<Icon icon="check-circle" />);
      const svg = document.querySelector('svg');
      expect(svg).toBeInTheDocument();
    });

    it('handles empty string icon name', () => {
      const consoleSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const { container } = render(<Icon icon={'' as any} />);
      expect(container.firstChild).toBeNull();
      consoleSpy.mockRestore();
    });
  });
  describe('Filled variant', () => {
    it('renders the filled variant of a nav icon', () => {
      const { container: filled } = render(<Icon icon="agenda" filled />);
      const { container: expected } = render(<PiCalendarFill />);

      expect(filled.querySelector('path')?.getAttribute('d')).toBe(
        expected.querySelector('path')?.getAttribute('d'),
      );
    });

    it('falls back to the outline icon when there is no filled variant', () => {
      const { container: filled } = render(<Icon icon="link" filled />);
      const { container: outline } = render(<Icon icon="link" />);

      expect(filled.querySelector('svg')).toBeInTheDocument();
      expect(filled.innerHTML).toBe(outline.innerHTML);
    });

    it('fills the bookmark of a favourite note', () => {
      const { container: filled } = render(<Icon icon="bookmark" filled />);
      const { container: expected } = render(<PiBookmarkSimpleFill />);

      expect(filled.querySelector('path')?.getAttribute('d')).toBe(
        expected.querySelector('path')?.getAttribute('d'),
      );
    });
  });

  describe('One icon family', () => {
    const phosphorIcons = new Set<unknown>(Object.values(phosphor));

    it('serves every named icon from Phosphor, except the colour Google G', () => {
      const others = Object.entries(iconMap)
        .filter(([, icon]) => !phosphorIcons.has(icon))
        .map(([name]) => name);

      expect(others).toEqual(['google']);
      expect(iconMap.google).toBe(FcGoogle);
    });

    it('serves every filled variant from Phosphor', () => {
      expect(Object.keys(filledIconMap)).toContain('bookmark');
      for (const icon of Object.values(filledIconMap)) {
        expect(phosphorIcons.has(icon)).toBe(true);
      }
    });

    it('draws the interview status with the Agenda calendar', () => {
      expect(iconMap.schedule).toBe(iconMap.agenda);
    });
  });
});
