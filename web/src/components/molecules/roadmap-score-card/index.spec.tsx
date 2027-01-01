import { act, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { RoadmapScoreCard, scoreBand } from './index';

describe('scoreBand', () => {
  it('reads 70 and up as strong, 50-69 as partial, below 50 as weak', () => {
    expect(scoreBand(100)).toBe('strong');
    expect(scoreBand(70)).toBe('strong');
    expect(scoreBand(69.5)).toBe('strong');
    expect(scoreBand(69)).toBe('partial');
    expect(scoreBand(50)).toBe('partial');
    expect(scoreBand(49)).toBe('weak');
    expect(scoreBand(0)).toBe('weak');
  });
});

describe('RoadmapScoreCard', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('shows the score, its band label, and tints only a strong match', () => {
    const { rerender } = render(<RoadmapScoreCard score={74} />);
    expect(screen.getByText('74%')).toBeInTheDocument();
    expect(screen.getByText('Strong match')).toBeInTheDocument();
    expect(screen.getByTestId('roadmap-score-card')).toHaveClass(
      'bg-success-weaker',
    );

    rerender(<RoadmapScoreCard score={58} />);
    expect(screen.getByText('Partial match')).toBeInTheDocument();
    expect(screen.getByTestId('roadmap-score-card')).toHaveClass('bg-surface');

    rerender(<RoadmapScoreCard score={12} />);
    expect(screen.getByText('Weak match')).toBeInTheDocument();
  });

  it('says the score is being computed, with no explanation to open yet', () => {
    render(<RoadmapScoreCard score={null} />);
    expect(screen.getByText('Scoring…')).not.toHaveAttribute('aria-hidden');
    expect(
      screen.getByText('The AI is comparing your CV with the offer'),
    ).not.toHaveAttribute('aria-hidden');
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.queryByRole('img')).toBeNull();
    expect(screen.getByTestId('roadmap-score-card')).toHaveClass('bg-surface');
  });

  it('says about how long is left while the path is being written', () => {
    vi.useFakeTimers();
    render(<RoadmapScoreCard score={null} waitingSince={Date.now()} />);
    expect(screen.getByText('About 40 seconds')).not.toHaveAttribute(
      'aria-hidden',
    );
    expect(screen.getByText('Scoring…')).toHaveAttribute('aria-hidden', 'true');

    act(() => vi.advanceTimersByTime(56_000));
    expect(screen.getByText('Longer than usual')).not.toHaveAttribute(
      'aria-hidden',
    );
    expect(screen.getByText('3 more minutes at most')).not.toHaveAttribute(
      'aria-hidden',
    );
    // Announced too, once.
    expect(
      screen.getByText('Longer than usual. 3 more minutes at most'),
    ).toHaveAttribute('aria-live', 'polite');
  });

  it('keeps every label in place to hold the width, but shows only the current one', () => {
    render(<RoadmapScoreCard score={58} />);
    expect(screen.getByText('Partial match')).not.toHaveAttribute(
      'aria-hidden',
    );
    expect(screen.getByText('Partial match')).not.toHaveClass('invisible');
    for (const other of ['Strong match', 'Weak match']) {
      expect(screen.getByText(other)).toHaveAttribute('aria-hidden', 'true');
      expect(screen.getByText(other)).toHaveClass('invisible');
    }
  });

  it('explains the score on demand and closes with Escape', async () => {
    const user = userEvent.setup();
    render(<RoadmapScoreCard score={74} />);
    const how = screen.getByRole('button', { name: 'How is it calculated?' });
    expect(how).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByText(/not a hiring probability/)).toBeNull();

    await user.click(how);
    expect(how).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText(/not a hiring probability/)).toBeInTheDocument();

    how.blur();
    await user.keyboard('{Escape}');
    expect(how).toHaveAttribute('aria-expanded', 'false');
    expect(how).toHaveFocus();
  });

  it('leaves focus alone on Escape when the user has moved elsewhere', async () => {
    const user = userEvent.setup();
    render(
      <div>
        <RoadmapScoreCard score={74} />
        <button type="button">elsewhere</button>
      </div>,
    );
    await user.click(screen.getByRole('button', { name: /calculated/ }));
    const elsewhere = screen.getByRole('button', { name: 'elsewhere' });
    elsewhere.focus();
    await user.keyboard('{Escape}');
    expect(screen.queryByText(/not a hiring probability/)).toBeNull();
    expect(elsewhere).toHaveFocus();
  });

  it('closes when the button is pressed again', async () => {
    const user = userEvent.setup();
    render(<RoadmapScoreCard score={74} />);
    const how = screen.getByRole('button', { name: /calculated/ });
    expect(how).not.toHaveAttribute('aria-controls');
    await user.click(how);
    expect(how).toHaveAttribute('aria-controls');
    await user.click(how);
    expect(how).toHaveAttribute('aria-expanded', 'false');
    expect(how).not.toHaveAttribute('aria-controls');
    expect(screen.queryByText(/not a hiring probability/)).toBeNull();
  });

  it('closes the explanation on a click outside', async () => {
    const user = userEvent.setup();
    render(
      <div>
        <RoadmapScoreCard score={74} />
        <p>outside</p>
      </div>,
    );
    await user.click(screen.getByRole('button', { name: /calculated/ }));
    fireEvent.mouseDown(screen.getByText('outside'));
    expect(screen.queryByText(/not a hiring probability/)).toBeNull();
  });
});
