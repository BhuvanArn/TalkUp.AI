import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { RoadmapTopicCard } from './index';

/**
 * jsdom reports every element as 0x0, so the card's clamp detection never
 * fires. Force scrollHeight > clientHeight so the card renders as a button
 * that opens the popover.
 */
const forceTruncation = () => {
  vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockReturnValue(200);
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(50);
};

const topic = {
  title: 'Kubernetes fundamentals',
  priority: 'HIGH' as const,
  rationale: 'Required by the offer, absent from the CV.',
  gap: true,
};

describe('RoadmapTopicCard', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('renders step, title, priority chip, rationale and gap marker', () => {
    render(<RoadmapTopicCard step={1} topic={topic} />);
    expect(screen.getByText('Step 1')).toBeInTheDocument();
    expect(screen.getByText('Kubernetes fundamentals')).toBeInTheDocument();
    expect(screen.getByText('HIGH')).toHaveClass(
      'bg-error-weak',
      'text-error-active',
    );
    expect(
      screen.getByText('Required by the offer, absent from the CV.'),
    ).toBeInTheDocument();
    expect(screen.getByText('Gap to close')).toBeInTheDocument();
  });

  it('maps MED and LOW priorities to warning and success tokens', () => {
    const { rerender } = render(
      <RoadmapTopicCard
        step={2}
        topic={{ ...topic, priority: 'MED', gap: false }}
      />,
    );
    expect(screen.getByText('MED')).toHaveClass(
      'bg-warning-weak',
      'text-warning-active',
    );
    expect(screen.queryByText('Gap to close')).not.toBeInTheDocument();
    rerender(
      <RoadmapTopicCard
        step={3}
        topic={{ ...topic, priority: 'LOW', gap: false }}
      />,
    );
    expect(screen.getByText('LOW')).toHaveClass(
      'bg-success-weak',
      'text-success-active',
    );
  });

  // The details open in place of the card, in the page flow: the path row
  // scrolls sideways, so an absolutely positioned popover would be clipped by
  // it (and make the row scroll vertically). The row grows instead.
  it('measures the clamp again when the card resizes', () => {
    let onResize: ResizeObserverCallback = () => {};
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(cb: ResizeObserverCallback) {
          onResize = cb;
        }
        observe() {}
        disconnect() {}
      },
    );
    render(<RoadmapTopicCard step={3} topic={topic} />);
    expect(screen.queryByRole('button', { name: /Step 3/ })).toBeNull();

    forceTruncation();
    act(() => onResize([], {} as ResizeObserver));
    const card = screen.getByRole('button', { name: /Step 3/ });

    // Open, the card is display:none: a resize then must not unclamp it.
    fireEvent.click(card);
    vi.restoreAllMocks();
    act(() => onResize([], {} as ResizeObserver));
    expect(card).toHaveAttribute('aria-expanded', 'true');
  });

  it('replaces the collapsed card with its details while open', () => {
    forceTruncation();
    render(<RoadmapTopicCard step={3} topic={topic} />);

    const card = screen.getByRole('button', { name: /Step 3/ });
    expect(card).not.toHaveClass('hidden');
    expect(card).not.toHaveAttribute('aria-controls');

    fireEvent.click(card);

    expect(card).toHaveClass('hidden');
    expect(card).toHaveAttribute('aria-hidden', 'true');
    expect(card).toHaveAttribute('inert');
    const panel = screen.getByRole('region', {
      name: /Kubernetes fundamentals/,
    });
    expect(panel).not.toHaveClass('absolute');
    expect(card).toHaveAttribute('aria-controls', panel.id);

    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(card).not.toHaveClass('hidden');
    expect(card).not.toHaveAttribute('inert');
  });
});
