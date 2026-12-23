import type { Application } from '@/services/applications/types';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { NextStepCard } from './index';

const app: Application = {
  applicationId: 'q1',
  companyName: 'Qonto',
  jobTitle: 'Product Designer',
  customName: null,
  status: 'interview',
  offerUrl: null,
  offerDetails: null,
  cvDetails: null,
  appliedAt: '2026-12-08T10:00:00',
  interviewAt: '2026-12-22T00:00:00',
  updatedAt: '2026-12-08T10:00:00',
  matchScore: null,
  matchScoreStatus: 'failed',
};

describe('NextStepCard', () => {
  it('shows the next interview, how soon, and resumes its training', () => {
    const onOpen = vi.fn();
    render(
      <NextStepCard
        step={{ kind: 'interview', application: app, days: 2 }}
        onOpen={onOpen}
      />,
    );
    expect(
      screen.getByRole('region', { name: 'Next interview' }),
    ).toHaveTextContent('Qonto');
    expect(screen.getByText('in 2 days')).toBeInTheDocument();
    expect(screen.getByText('Tuesday 22 December')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Open the roadmap' }));
    expect(onOpen).toHaveBeenCalledWith('q1');
  });

  it('says today and tomorrow in words', () => {
    const { rerender } = render(
      <NextStepCard
        step={{ kind: 'interview', application: app, days: 0 }}
        onOpen={vi.fn()}
      />,
    );
    expect(screen.getByText('today')).toBeInTheDocument();
    rerender(
      <NextStepCard
        step={{ kind: 'interview', application: app, days: 1 }}
        onOpen={vi.fn()}
      />,
    );
    expect(screen.getByText('tomorrow')).toBeInTheDocument();
  });

  it('nudges a follow-up when no interview is coming', () => {
    render(
      <NextStepCard
        step={{
          kind: 'followUp',
          application: { ...app, status: 'sent', interviewAt: null },
          days: 12,
        }}
        onOpen={vi.fn()}
      />,
    );
    expect(
      screen.getByRole('region', { name: 'Worth a follow-up' }),
    ).toHaveTextContent('No news for 12 days');
    expect(
      screen.getByRole('button', { name: 'Open the application' }),
    ).toBeInTheDocument();
  });
});
