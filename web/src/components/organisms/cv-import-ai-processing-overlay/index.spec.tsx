import { act, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AIProcessingOverlay } from './index';

describe('AIProcessingOverlay', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('takes the focus and says how long, and what comes next', () => {
    render(<AIProcessingOverlay />);
    const dialog = screen.getByRole('dialog', {
      name: 'Reading the offer and your CV',
    });
    expect(dialog).toHaveFocus();
    expect(dialog).toHaveAccessibleDescription(
      'About 20 seconds Then your path is written on its own page, in about 40 seconds.',
    );
  });

  it('counts down, then says it is taking longer', () => {
    render(<AIProcessingOverlay />);
    act(() => vi.advanceTimersByTime(11_000));
    expect(screen.getByText('About 10 seconds')).toBeInTheDocument();
    act(() => vi.advanceTimersByTime(10_000));
    expect(screen.getByText('A few more seconds')).toBeInTheDocument();
    act(() => vi.advanceTimersByTime(15_000));
    expect(screen.getByText('Longer than usual')).toBeInTheDocument();
    expect(screen.getByText('We are still reading.')).toBeInTheDocument();
  });
});
