import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { RoadmapScoreCard, scoreBand } from './index';

describe('scoreBand', () => {
  it('reads 70 and up as strong, 50-69 as partial, below 50 as weak', () => {
    expect(scoreBand(100)).toBe('strong');
    expect(scoreBand(70)).toBe('strong');
    expect(scoreBand(69)).toBe('partial');
    expect(scoreBand(50)).toBe('partial');
    expect(scoreBand(49)).toBe('weak');
    expect(scoreBand(0)).toBe('weak');
  });
});

describe('RoadmapScoreCard', () => {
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

  it('explains the score on demand and closes with Escape', async () => {
    const user = userEvent.setup();
    render(<RoadmapScoreCard score={74} />);
    const how = screen.getByRole('button', { name: 'How is it calculated?' });
    expect(how).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByText(/not a hiring probability/)).toBeNull();

    await user.click(how);
    expect(how).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText(/not a hiring probability/)).toBeInTheDocument();

    await user.keyboard('{Escape}');
    expect(how).toHaveAttribute('aria-expanded', 'false');
    expect(how).toHaveFocus();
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
