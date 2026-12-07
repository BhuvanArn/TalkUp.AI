import type { Application } from '@/services/applications/types';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { ApplicationsTable } from './index';

const app = (overrides: Partial<Application>): Application => ({
  applicationId: 'a',
  companyName: 'Qonto',
  jobTitle: 'Data engineer',
  status: 'sent',
  offerUrl: null,
  offerDetails: null,
  cvDetails: null,
  appliedAt: '2026-11-01T00:00:00.000Z',
  interviewAt: null,
  updatedAt: '2026-12-01T00:00:00.000Z',
  matchScore: null,
  matchScoreStatus: 'failed',
  ...overrides,
});

const apps = [
  app({ applicationId: '1', companyName: 'Qonto', matchScore: 68 }),
  app({
    applicationId: '2',
    companyName: 'Alan',
    status: 'interview',
    interviewAt: '2026-12-11T09:00:00.000Z',
    matchScore: 81,
    matchScoreStatus: 'ready',
  }),
  app({ applicationId: '3', companyName: 'Leboncoin', status: 'interview' }),
];

const table = () => within(screen.getByRole('table'));
const companyCells = () =>
  table()
    .getAllByRole('row')
    .slice(1)
    .map((row) => within(row).getAllByRole('cell')[0].textContent);

describe('ApplicationsTable', () => {
  it('shows a loading ring while the score is calculated, and an empty cell when none is coming', () => {
    render(
      <ApplicationsTable
        applications={[
          app({
            applicationId: '1',
            companyName: 'Qonto',
            matchScoreStatus: 'pending',
          }),
          app({
            applicationId: '2',
            companyName: 'Alan',
            matchScoreStatus: 'failed',
          }),
        ]}
        sortKey="company"
        sortDir="asc"
        onSortChange={vi.fn()}
        onOpenTraining={vi.fn()}
      />,
    );
    const matchCell = (company: string) =>
      within(
        table().getByRole('row', { name: new RegExp(company) }),
      ).getAllByRole('cell')[4];
    expect(matchCell('Qonto')).toHaveTextContent('Calculating');
    // The ring stops under reduced motion (motion-safe).
    expect(
      matchCell('Qonto').querySelector('[class*="motion-safe:animate-spin"]'),
    ).not.toBeNull();
    expect(matchCell('Alan')).toHaveTextContent('None');
    expect(
      matchCell('Alan').querySelector('[class*="animate-spin"]'),
    ).toBeNull();
  });

  it('sorts by the given column and marks it with aria-sort', () => {
    render(
      <ApplicationsTable
        applications={apps}
        sortKey="match"
        sortDir="desc"
        onSortChange={vi.fn()}
        onOpenTraining={vi.fn()}
      />,
    );
    // No score yet goes last.
    expect(companyCells()).toEqual(['Alan', 'Qonto', 'Leboncoin']);
    expect(
      table().getByRole('columnheader', { name: /Match/ }),
    ).toHaveAttribute('aria-sort', 'descending');
    expect(
      table().getByRole('columnheader', { name: /Company/ }),
    ).not.toHaveAttribute('aria-sort');
  });

  it('flips the active column and starts others in their natural order', async () => {
    const user = userEvent.setup();
    const onSortChange = vi.fn();
    render(
      <ApplicationsTable
        applications={apps}
        sortKey="updated"
        sortDir="desc"
        onSortChange={onSortChange}
        onOpenTraining={vi.fn()}
      />,
    );
    await user.click(table().getByRole('button', { name: /Last update/ }));
    expect(onSortChange).toHaveBeenLastCalledWith('updated', 'asc');
    await user.click(table().getByRole('button', { name: /Company/ }));
    expect(onSortChange).toHaveBeenLastCalledWith('company', 'asc');
    await user.click(table().getByRole('button', { name: /Match/ }));
    expect(onSortChange).toHaveBeenLastCalledWith('match', 'desc');
  });

  it('shows the score, the interview date, or what is missing', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-07T12:00:00.000Z'));
    try {
      render(
        <ApplicationsTable
          applications={[
            ...apps,
            app({
              applicationId: '4',
              companyName: 'Swile',
              interviewAt: '2027-01-05T09:00:00.000Z',
            }),
          ]}
          sortKey="company"
          sortDir="asc"
          onSortChange={vi.fn()}
          onOpenTraining={vi.fn()}
        />,
      );
      const [alan, leboncoin, qonto, swile] = table()
        .getAllByRole('row')
        .slice(1);
      expect(alan).toHaveTextContent('81%');
      // The year only shows when it is not this one.
      expect(alan).toHaveTextContent('11 Dec');
      expect(alan).not.toHaveTextContent('2026');
      expect(swile).toHaveTextContent('5 Jan 2027');
      // An interview without a date asks for one; an empty value is an empty
      // cell that screen readers read as "None", with no dash.
      expect(leboncoin).toHaveTextContent('Not set');
      expect(leboncoin).toHaveTextContent('None');
      expect(leboncoin).not.toHaveTextContent('—');
      // The status is a word, not a coloured pill.
      expect(within(qonto).getByText('Sent')).not.toHaveClass('rounded-full');
    } finally {
      vi.useRealTimers();
    }
  });

  it('shows the empty state inside the table when nothing matches', () => {
    render(
      <ApplicationsTable
        applications={[]}
        sortKey="company"
        sortDir="asc"
        onSortChange={vi.fn()}
        onOpenTraining={vi.fn()}
        emptyState={<p>Nothing here</p>}
      />,
    );
    expect(table().getByText('Nothing here')).toBeInTheDocument();
    expect(table().getAllByRole('columnheader')).toHaveLength(6);
  });

  it('opens the application from its company, and marks the search', async () => {
    const user = userEvent.setup();
    const onOpenTraining = vi.fn();
    render(
      <ApplicationsTable
        applications={apps}
        sortKey="company"
        sortDir="asc"
        onSortChange={vi.fn()}
        query="qon"
        onOpenTraining={onOpenTraining}
      />,
    );
    await user.click(table().getByRole('button', { name: /^Qon\s?to$/ }));
    expect(onOpenTraining).toHaveBeenCalledWith('1');
    expect(
      table()
        .getAllByText('Qon')
        .every((el) => el.tagName === 'MARK'),
    ).toBe(true);
  });
});
