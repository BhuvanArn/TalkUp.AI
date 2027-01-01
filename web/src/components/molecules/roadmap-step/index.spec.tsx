import type {
  RoadmapPractice,
  RoadmapTopic,
} from '@/services/applications/types';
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

const practice = (
  verdict: RoadmapPractice['verdict'],
  extra: Partial<RoadmapPractice> = {},
): RoadmapPractice => ({
  interview_id: 'i1',
  date: '2026-06-14T10:00:00.000Z',
  verdict,
  quote: 'we restarted it',
  feedback: 'Say how you found the cause.',
  answered: false,
  ...extra,
});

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

  describe('after a simulation', () => {
    const with_ = (
      ready: boolean,
      verdict: RoadmapPractice['verdict'],
      extra?: Partial<RoadmapPractice>,
    ) => ({ topic: { ...topic, ready, practice: practice(verdict, extra) } });
    const button = (name: string) => screen.getByRole('button', { name });

    it('says how the step went, on what words, and what to change', () => {
      setup(with_(false, 'to_improve'));
      expect(
        screen.getByRole('heading', { name: 'June 14 simulation: to work on' }),
      ).toBeInTheDocument();
      expect(
        screen.getByText('You said: “we restarted it”'),
      ).toBeInTheDocument();
      expect(
        screen.getByText('Say how you found the cause.'),
      ).toBeInTheDocument();
      expect(
        screen.getByRole('button', { name: /explain how/i }),
      ).toHaveTextContent('To work on after your simulation');
      expect(button('I’m ready')).toBeInTheDocument();
      expect(button('Prepare with Tali')).toHaveClass('bg-accent');
    });

    it('proposes to mark a solid step ready, without doing it', () => {
      const { onReady } = setup(with_(false, 'solid'));
      expect(
        screen.getByText('Mark the step ready if you agree.'),
      ).toBeInTheDocument();
      expect(button('I’m ready')).toHaveClass('bg-accent');
      expect(button('Prepare with Tali')).not.toHaveClass('bg-accent');
      expect(onReady).not.toHaveBeenCalled();
      fireEvent.click(button('I’m ready'));
      expect(onReady).toHaveBeenCalledWith(true);
    });

    it('asks for no confirmation once the candidate unmarked a solid step', () => {
      setup(with_(false, 'solid', { answered: true }));
      expect(
        screen.queryByText('Mark the step ready if you agree.'),
      ).not.toBeInTheDocument();
      expect(button('Prepare with Tali')).toHaveClass('bg-accent');
    });

    it('asks what to do of a ready step that went badly', () => {
      const { onReady } = setup(with_(true, 'to_improve'));
      const toggle = screen.getByRole('button', { name: /explain how/i });
      expect(toggle).toHaveTextContent('Ready');
      expect(toggle).toHaveTextContent('To work on after your simulation');
      // One way to answer, not two.
      expect(
        screen.getAllByRole('button', { name: 'Work on it again' }),
      ).toHaveLength(1);
      fireEvent.click(button('Work on it again'));
      fireEvent.click(button('Keep it ready'));
      expect(onReady.mock.calls).toEqual([[false], [true]]);
    });

    it('keeps the verdict but asks nothing more once answered', () => {
      setup(with_(true, 'to_improve', { answered: true }));
      expect(screen.queryByText('Keep it ready')).not.toBeInTheDocument();
      expect(screen.getByText(/we restarted it/)).toBeInTheDocument();
      expect(
        screen.getByRole('button', { name: /explain how/i }),
      ).not.toHaveTextContent('To work on');
    });
  });
});
