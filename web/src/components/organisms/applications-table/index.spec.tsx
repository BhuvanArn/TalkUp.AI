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
    render(
      <ApplicationsTable
        applications={apps}
        sortKey="company"
        sortDir="asc"
        onSortChange={vi.fn()}
        onOpenTraining={vi.fn()}
      />,
    );
    const [alan, leboncoin, qonto] = table().getAllByRole('row').slice(1);
    expect(alan).toHaveTextContent('81%');
    expect(alan).toHaveTextContent('11 Dec 2026');
    // An interview without a date asks for one; no score reads "None".
    expect(leboncoin).toHaveTextContent('not set');
    expect(leboncoin).toHaveTextContent('None');
    expect(within(qonto).getByText('Sent')).toBeInTheDocument();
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
