import { act, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { Tooltip } from './index';

const renderTooltip = (describe?: boolean) =>
  render(
    <Tooltip content="Explains the button" describe={describe}>
      {(trigger) => (
        <button type="button" {...trigger}>
          Trigger
        </button>
      )}
    </Tooltip>,
  );

describe('Tooltip', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('opens at once on keyboard focus, describes its trigger, and closes on Escape', async () => {
    const user = userEvent.setup();
    renderTooltip();
    expect(screen.queryByRole('tooltip')).toBeNull();

    await user.tab();
    expect(screen.getByRole('tooltip')).toHaveTextContent(
      'Explains the button',
    );
    expect(screen.getByRole('button')).toHaveAccessibleDescription(
      'Explains the button',
    );

    await user.keyboard('{Escape}');
    expect(screen.queryByRole('tooltip')).toBeNull();
  });

  it('waits before opening on hover, and stays open while the pointer is on it', () => {
    vi.useFakeTimers();
    renderTooltip();
    const button = screen.getByRole('button');

    fireEvent.mouseEnter(button);
    act(() => vi.advanceTimersByTime(200));
    expect(screen.queryByRole('tooltip')).toBeNull();
    act(() => vi.advanceTimersByTime(100));
    const tooltip = screen.getByRole('tooltip');

    // Moving from the trigger onto the tooltip keeps it open (WCAG 1.4.13).
    fireEvent.mouseLeave(button);
    fireEvent.mouseEnter(tooltip);
    act(() => vi.advanceTimersByTime(500));
    expect(screen.getByRole('tooltip')).toBeInTheDocument();

    fireEvent.mouseLeave(tooltip);
    expect(screen.queryByRole('tooltip')).toBeNull();
  });

  it('closes when the page scrolls', async () => {
    const user = userEvent.setup();
    renderTooltip();
    await user.tab();
    await screen.findByRole('tooltip');
    fireEvent.scroll(window);
    expect(screen.queryByRole('tooltip')).toBeNull();
  });

  it('can stay out of the accessible description when it repeats the name', () => {
    renderTooltip(false);
    expect(screen.getByRole('button')).not.toHaveAttribute('aria-describedby');
  });
});
