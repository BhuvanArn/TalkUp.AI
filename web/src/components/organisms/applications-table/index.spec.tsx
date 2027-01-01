import type { Application } from '@/services/applications/types';
import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { ApplicationsTable } from './index';

const app = (overrides: Partial<Application>): Application => ({
  applicationId: 'a',
  companyName: 'Qonto',
  jobTitle: 'Data engineer',
  customName: null,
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
  it('pulses a bar while the score is calculated, and explains a score that is not coming', async () => {
    const user = userEvent.setup();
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
        onInterviewAtChange={vi.fn()}
      />,
    );
    const matchCell = (company: string) =>
      within(
        table().getByRole('row', { name: new RegExp(company) }),
      ).getAllByRole('cell')[4];
    expect(matchCell('Qonto')).toHaveTextContent('Calculating');
    // The bar stops under reduced motion (motion-safe).
    expect(
      matchCell('Qonto').querySelector('[class*="motion-safe:animate-pulse"]'),
    ).not.toBeNull();

    // A failed score is an icon whose tooltip says why, on keyboard focus.
    const icon = within(matchCell('Alan')).getByRole('img', {
      name: /^No score: the calculation didn.t finish/,
    });
    expect(screen.queryByRole('tooltip')).toBeNull();
    // Tab to it, like a keyboard user.
    while (document.activeElement !== icon) await user.tab();
    expect(screen.getByRole('tooltip')).toHaveTextContent(
      'Open the preparation path to run it again',
    );
    // Named by the hint, not described by it too: read once.
    expect(icon).not.toHaveAttribute('aria-describedby');
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('tooltip')).toBeNull();
  });

  it('sets a missing interview date from the calendar button, for sent and interview applications only', () => {
    const onInterviewAtChange = vi.fn();
    render(
      <ApplicationsTable
        applications={[
          app({ applicationId: '1', companyName: 'Qonto', status: 'sent' }),
          app({ applicationId: '2', companyName: 'Alan', status: 'interview' }),
          app({
            applicationId: '3',
            companyName: 'Mirakl',
            status: 'accepted',
          }),
        ]}
        sortKey="company"
        sortDir="asc"
        onSortChange={vi.fn()}
        onOpenTraining={vi.fn()}
        onInterviewAtChange={onInterviewAtChange}
      />,
    );
    const row = (company: string) =>
      within(table().getByRole('row', { name: new RegExp(company) }));
    // Interview column: always shown. Sent: revealed on row hover or focus.
    const interview = row('Alan').getByRole('button', {
      name: 'Interview date not set: click to add it',
    });
    expect(interview).not.toHaveClass('opacity-0');
    const sent = row('Qonto').getByRole('button', {
      name: 'Add the interview date',
    });
    expect(sent).toHaveClass('opacity-0');
    expect(row('Mirakl').queryByLabelText(/interview date/i)).toBeNull();

    // It opens the date panel, its typed field focused.
    fireEvent.click(interview);
    const field = screen.getByRole('textbox', {
      name: 'Interview date not set: click to add it',
    });
    expect(field).toHaveFocus();
    fireEvent.change(field, { target: { value: '12152026' } });
    expect(onInterviewAtChange).toHaveBeenCalledWith(
      '2',
      new Date(2026, 11, 15, 12).toISOString(),
    );
  });

  it('moves the focus to the date that replaces the button once it is saved', () => {
    const props = {
      sortKey: 'company' as const,
      sortDir: 'asc' as const,
      onSortChange: vi.fn(),
      onOpenTraining: vi.fn(),
      onInterviewAtChange: vi.fn(),
    };
    const alan = app({
      applicationId: '2',
      companyName: 'Alan',
      status: 'interview',
    });
    const { rerender } = render(
      <ApplicationsTable applications={[alan]} {...props} />,
    );
    fireEvent.click(
      screen.getByRole('button', {
        name: 'Interview date not set: click to add it',
      }),
    );
    fireEvent.change(
      screen.getByRole('textbox', {
        name: 'Interview date not set: click to add it',
      }),
      { target: { value: '01122027' } },
    );
    expect(props.onInterviewAtChange).toHaveBeenCalledOnce();

    // The optimistic update lands: the row now shows the date.
    rerender(
      <ApplicationsTable
        applications={[
          { ...alan, interviewAt: new Date(2027, 0, 12).toISOString() },
        ]}
        {...props}
      />,
    );
    // Without the year, which only shows when it is not this one.
    expect(document.activeElement).toHaveTextContent('12 Jan');
  });

  it('shows a custom name first and the company in the role cell', () => {
    render(
      <ApplicationsTable
        applications={[
          app({ applicationId: '9', customName: 'Mon alternance' }),
        ]}
        sortKey="updated"
        sortDir="desc"
        onSortChange={vi.fn()}
        onOpenTraining={vi.fn()}
        onInterviewAtChange={vi.fn()}
      />,
    );
    const cells = within(table().getAllByRole('row')[1]).getAllByRole('cell');
    expect(cells[0]).toHaveTextContent('Mon alternance');
    expect(cells[1]).toHaveTextContent('Qonto · Data engineer');
  });

  it('sorts by the given column and marks it with aria-sort', () => {
    render(
      <ApplicationsTable
        applications={apps}
        sortKey="match"
        sortDir="desc"
        onSortChange={vi.fn()}
        onOpenTraining={vi.fn()}
        onInterviewAtChange={vi.fn()}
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
        onInterviewAtChange={vi.fn()}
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
          onInterviewAtChange={vi.fn()}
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
      // An interview without a date offers to set it; a score that is not
      // coming is an icon named from "No score"; no dash anywhere.
      expect(
        within(leboncoin).getByLabelText(
          'Interview date not set: click to add it',
        ),
      ).toBeInTheDocument();
      expect(
        within(leboncoin).getByRole('img', { name: /^No score/ }),
      ).toBeInTheDocument();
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
        onInterviewAtChange={vi.fn()}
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
        onInterviewAtChange={vi.fn()}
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

  it('keeps the spaces around a highlight in the company cell', () => {
    render(
      <ApplicationsTable
        applications={[
          app({ applicationId: '9', customName: 'Zebra Data Dream' }),
        ]}
        sortKey="updated"
        sortDir="desc"
        onSortChange={vi.fn()}
        query="zebra"
        onOpenTraining={vi.fn()}
        onInterviewAtChange={vi.fn()}
      />,
    );
    const button = table().getByRole('button', { name: 'Zebra Data Dream' });
    // The flex button holds one inline span: the mark and the text after it
    // stay in one line box, so the space between them is kept.
    expect(button.children).toHaveLength(1);
    expect(button.firstElementChild?.tagName).toBe('SPAN');
    expect(button.firstElementChild).toHaveTextContent('Zebra Data Dream', {
      normalizeWhitespace: false,
    });
  });
});
