import type { RoadmapTopic } from '@/services/applications/types';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { RoadmapStep } from './index';

const topic: RoadmapTopic = {
  title: 'Explain how a cluster recovers',
  priority: 'HIGH',
  rationale: 'The offer asks for it and the CV does not show it.',
  gap: true,
  actions: ['Deploy one service on a local cluster.', 'Kill a pod and watch.'],
  question: 'What happens when a pod dies?',
  ready: false,
};

const setup = (props: Partial<Parameters<typeof RoadmapStep>[0]> = {}) => {
  const handlers = {
    onToggle: vi.fn(),
    onReady: vi.fn(),
    onAskTali: vi.fn(),
  };
  render(<RoadmapStep topic={topic} current open {...handlers} {...props} />);
  return handlers;
};

describe('RoadmapStep', () => {
  it('says why, how, and what the recruiter could ask', () => {
    setup();
    expect(
      screen.getByRole('article', { name: 'Explain how a cluster recovers' }),
    ).toBeInTheDocument();
    expect(screen.getByText(/the CV does not show it/)).toBeInTheDocument();
    expect(screen.getAllByRole('listitem').map((li) => li.textContent)).toEqual(
      topic.actions,
    );
    expect(
      screen.getByText('What happens when a pod dies?'),
    ).toBeInTheDocument();
  });

  it('closed, keeps the title and what sets it apart', () => {
    const { onToggle } = setup({ open: false });
    const toggle = screen.getByRole('button', {
      name: /explain how a cluster recovers/i,
    });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(toggle).toHaveTextContent('Do this now');
    expect(toggle).toHaveTextContent('In the offer, missing from your CV');
    expect(
      screen.queryByText('What happens when a pod dies?'),
    ).not.toBeInTheDocument();
    fireEvent.click(toggle);
    expect(onToggle).toHaveBeenCalledOnce();
  });

  it('marks the step ready', () => {
    const { onReady } = setup();
    fireEvent.click(screen.getByRole('button', { name: 'I’m ready' }));
    expect(onReady).toHaveBeenCalledWith(true);
  });

  it('once ready, says so instead of the gap and offers to undo', () => {
    const { onReady } = setup({
      topic: { ...topic, ready: true },
      current: false,
    });
    const toggle = screen.getByRole('button', {
      name: /explain how a cluster recovers/i,
    });
    expect(toggle).toHaveTextContent('Ready');
    expect(toggle).not.toHaveTextContent('missing from your CV');
    fireEvent.click(screen.getByRole('button', { name: 'Work on it again' }));
    expect(onReady).toHaveBeenCalledWith(false);
  });

  it('leaves out the blocks an old roadmap has no text for', () => {
    setup({ topic: { ...topic, actions: [], question: '' } });
    expect(screen.queryByText('How to work on it')).not.toBeInTheDocument();
    expect(screen.queryByText('You could be asked')).not.toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Prepare with Tali' }),
    ).toBeInTheDocument();
  });
});
