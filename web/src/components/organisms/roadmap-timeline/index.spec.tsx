import type { Roadmap } from '@/services/applications/types';
import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { RoadmapTimeline, RoadmapTimelineLoading } from './index';

const roadmap: Roadmap = {
  match_score: 62,
  summary: 'Close the Kubernetes gap.',
  topics: [
    {
      title: 'Kubernetes fundamentals',
      priority: 'HIGH',
      rationale: 'Required by the offer, absent from the CV.',
      gap: true,
    },
    {
      title: 'System design refresh',
      priority: 'LOW',
      rationale: 'Already solid, keep it warm.',
      gap: false,
    },
  ],
  talking_points: [],
};

describe('RoadmapTimeline', () => {
  it('renders one card per topic in order, then the goal card', () => {
    render(<RoadmapTimeline roadmap={roadmap} interviewAt={null} />);
    const steps = within(screen.getByTestId('roadmap-timeline')).getAllByRole(
      'listitem',
    );
    expect(steps).toHaveLength(3);
    expect(within(steps[0]).getByText('Step 1')).toBeInTheDocument();
    expect(
      within(steps[0]).getByText('Kubernetes fundamentals'),
    ).toBeInTheDocument();
    expect(within(steps[1]).getByText('Step 2')).toBeInTheDocument();
    expect(
      within(steps[2]).getByText('Ready for the interview'),
    ).toBeInTheDocument();
    // The goal dot is an icon, not a typed check mark.
    expect(steps[2]).not.toHaveTextContent('✓');
    expect(steps[2].querySelector('[data-rail-dot] svg')).not.toBeNull();
  });

  it('shows the path being built: waiting dots, what each step will hold, the real goal', () => {
    render(<RoadmapTimelineLoading interviewAt={null} />);
    const steps = within(
      screen.getByTestId('roadmap-timeline-loading'),
    ).getAllByRole('listitem');
    expect(steps).toHaveLength(4);
    expect(steps[0]).toHaveTextContent(
      'The gaps between your CV and the offer',
    );
    expect(steps[2]).toHaveTextContent('With what to prepare for each one');
    expect(steps[3]).toHaveTextContent('Ready for the interview');
    // Each waiting dot lights up in turn.
    const delays = steps
      .slice(0, 3)
      .map(
        (step) =>
          step.querySelector<HTMLElement>('[data-rail-dot]')?.style
            .animationDelay,
      );
    expect(delays).toEqual(['0s', '0.6s', '1.2s']);
  });

  it('no longer carries the match score: it lives in the header card', () => {
    render(<RoadmapTimeline roadmap={roadmap} interviewAt={null} />);
    expect(screen.queryByText('62%')).not.toBeInTheDocument();
  });

  it('dates the goal card when the interview date is set', () => {
    render(
      <RoadmapTimeline
        roadmap={roadmap}
        interviewAt="2026-07-26T10:00:00.000Z"
      />,
    );
    expect(screen.getByText('on 26 Jul 2026')).toBeInTheDocument();
  });

  it('asks for the interview date when it is not set', () => {
    render(<RoadmapTimeline roadmap={roadmap} interviewAt={null} />);
    expect(
      screen.getByText('Set the interview date to plan your weeks.'),
    ).toBeInTheDocument();
  });

  it('falls back to the no-date line when the date is unparsable', () => {
    render(<RoadmapTimeline roadmap={roadmap} interviewAt="not a date" />);
    expect(
      screen.getByText('Set the interview date to plan your weeks.'),
    ).toBeInTheDocument();
  });

  it('is a vertical list on narrow screens and one row on lg+', () => {
    render(<RoadmapTimeline roadmap={roadmap} interviewAt={null} />);
    const rail = screen.getByTestId('roadmap-timeline');
    expect(rail).toHaveClass('flex-col', 'lg:grid', 'lg:grid-flow-col');
  });

  it('renders the action bar it is given', () => {
    render(
      <RoadmapTimeline
        roadmap={roadmap}
        interviewAt={null}
        actions={<button type="button">Start simulation</button>}
      />,
    );
    expect(
      screen.getByRole('button', { name: 'Start simulation' }),
    ).toBeInTheDocument();
  });
});
