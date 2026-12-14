import type { Application } from '@/services/applications/types';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { ApplicationsKanban } from './index';

const noop = () => undefined;

const make = (id: string, status: Application['status']): Application => ({
  applicationId: id,
  companyName: `Co ${id}`,
  jobTitle: 'Role',
  customName: null,
  status,
  offerUrl: null,
  offerDetails: null,
  cvDetails: null,
  appliedAt: '2026-07-01T00:00:00.000Z',
  interviewAt: null,
  updatedAt: '2026-07-08T00:00:00.000Z',
  matchScore: null,
  matchScoreStatus: 'failed',
});

describe('ApplicationsKanban', () => {
  it('groups applications into their status columns with counters', () => {
    render(
      <ApplicationsKanban
        applications={[
          make('a1', 'sent'),
          make('a2', 'interview'),
          make('a3', 'interview'),
        ]}
        pendingIds={new Set()}
        onStatusChange={noop}
        onDelete={noop}
        onInterviewAtChange={noop}
        onOpenTraining={noop}
      />,
    );
    expect(screen.getByText('Sent')).toBeInTheDocument();
    const interviewColumn = screen.getByTestId('kanban-column-interview');
    expect(interviewColumn).toHaveTextContent('Co a2');
    expect(interviewColumn).toHaveTextContent('Co a3');
    expect(interviewColumn).toHaveTextContent('2');
  });

  it('shows an empty hint in columns without applications', () => {
    render(
      <ApplicationsKanban
        applications={[make('a1', 'sent')]}
        pendingIds={new Set()}
        onStatusChange={noop}
        onDelete={noop}
        onInterviewAtChange={noop}
        onOpenTraining={noop}
      />,
    );
    expect(screen.getByTestId('kanban-column-accepted')).toHaveTextContent(
      'Drop a card here',
    );
  });

  it('says "None here" in empty columns while filtering, and marks the search', () => {
    render(
      <ApplicationsKanban
        applications={[make('a1', 'sent')]}
        pendingIds={new Set()}
        onStatusChange={noop}
        onDelete={noop}
        onInterviewAtChange={noop}
        onOpenTraining={noop}
        isFiltered
        query="a1"
      />,
    );
    expect(screen.getByTestId('kanban-column-accepted')).toHaveTextContent(
      'None here',
    );
    expect(screen.getByText('a1').tagName).toBe('MARK');
  });

  it('folds the Rejected column to a summary and moves focus as it toggles', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    const Board = () => {
      const [collapsed, setCollapsed] = useState(true);
      return (
        <ApplicationsKanban
          applications={[make('a1', 'rejected'), make('a2', 'rejected')]}
          pendingIds={new Set()}
          onStatusChange={noop}
          onDelete={noop}
          onInterviewAtChange={noop}
          onOpenTraining={noop}
          rejectedCollapsed={collapsed}
          onRejectedCollapsedChange={(next) => {
            setCollapsed(next);
            onChange(next);
          }}
        />
      );
    };
    render(<Board />);
    const column = screen.getByTestId('kanban-column-rejected');
    expect(column).toHaveTextContent(
      '2 hidden: rejections stay out of the way.',
    );
    expect(column).not.toHaveTextContent('Co a1');

    await user.click(screen.getByRole('button', { name: 'Show' }));
    expect(onChange).toHaveBeenLastCalledWith(false);
    expect(column).toHaveTextContent('Co a1');
    expect(screen.getByRole('button', { name: 'Hide' })).toHaveFocus();

    await user.click(screen.getByRole('button', { name: 'Hide' }));
    expect(onChange).toHaveBeenLastCalledWith(true);
    expect(screen.getByRole('button', { name: 'Show' })).toHaveFocus();
  });

  it('never folds an empty Rejected column', () => {
    render(
      <ApplicationsKanban
        applications={[make('a1', 'sent')]}
        pendingIds={new Set()}
        onStatusChange={noop}
        onDelete={noop}
        onInterviewAtChange={noop}
        onOpenTraining={noop}
        rejectedCollapsed
        onRejectedCollapsedChange={noop}
      />,
    );
    expect(screen.queryByRole('button', { name: 'Show' })).toBeNull();
    expect(screen.getByTestId('kanban-column-rejected')).toHaveTextContent(
      'Rejections archive here',
    );
  });
});
