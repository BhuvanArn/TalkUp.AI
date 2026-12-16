import type { Application } from '@/services/applications/types';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { ApplicationsToolbar } from './index';

const app = (
  id: string,
  companyName: string,
  status: Application['status'],
): Application => ({
  applicationId: id,
  companyName,
  jobTitle: 'Role',
  customName: null,
  status,
  offerUrl: null,
  offerDetails: null,
  cvDetails: null,
  appliedAt: '2026-11-01T00:00:00.000Z',
  interviewAt: null,
  updatedAt: '2026-12-01T00:00:00.000Z',
  matchScore: null,
  matchScoreStatus: 'failed',
});

const apps = [
  app('1', 'Qonto', 'sent'),
  app('2', 'Qonto', 'interview'),
  app('3', 'Alan', 'rejected'),
];

describe('ApplicationsToolbar', () => {
  it('always shows the view toggle, and search and filters only when asked', () => {
    const { rerender } = render(
      <ApplicationsToolbar
        applications={apps}
        search={{}}
        onSearchChange={vi.fn()}
        showFilters={false}
      />,
    );
    expect(screen.getByRole('button', { name: 'Board' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(screen.queryByRole('searchbox')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Status' })).toBeNull();

    rerender(
      <ApplicationsToolbar
        applications={apps}
        search={{}}
        onSearchChange={vi.fn()}
        showFilters
      />,
    );
    expect(screen.getByRole('searchbox')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Status' })).toBeInTheDocument();
  });

  it('writes the view, the search and the filters through onSearchChange', async () => {
    const user = userEvent.setup();
    const onSearchChange = vi.fn();
    render(
      <ApplicationsToolbar
        applications={apps}
        search={{}}
        onSearchChange={onSearchChange}
        showFilters
      />,
    );

    await user.click(screen.getByRole('button', { name: 'Table' }));
    expect(onSearchChange).toHaveBeenLastCalledWith({ view: 'table' });

    fireEvent.change(screen.getByRole('searchbox'), {
      target: { value: ' qonto ' },
    });
    await waitFor(() =>
      expect(onSearchChange).toHaveBeenLastCalledWith({ q: 'qonto' }),
    );

    await user.click(screen.getByRole('button', { name: 'Company' }));
    // Companies are listed once each, sorted, with their count.
    const companies = screen.getAllByRole('checkbox');
    expect(companies.map((c) => c.closest('label')?.textContent)).toEqual([
      'Alan1',
      'Qonto2',
    ]);
    await user.click(screen.getByRole('checkbox', { name: /Qonto/ }));
    expect(onSearchChange).toHaveBeenLastCalledWith({ company: 'Qonto' });
  });

  it('writes the search once typing pauses, not on every key', async () => {
    const user = userEvent.setup();
    const onSearchChange = vi.fn();
    render(
      <ApplicationsToolbar
        applications={apps}
        search={{}}
        onSearchChange={onSearchChange}
        showFilters
      />,
    );
    await user.type(screen.getByRole('searchbox'), 'qonto');
    expect(screen.getByRole('searchbox')).toHaveValue('qonto');
    await waitFor(() =>
      expect(onSearchChange).toHaveBeenCalledWith({ q: 'qonto' }),
    );
    expect(onSearchChange).toHaveBeenCalledTimes(1);
  });

  it('follows a search changed elsewhere, such as the back button', () => {
    const { rerender } = render(
      <ApplicationsToolbar
        applications={apps}
        search={{ q: 'qonto' }}
        onSearchChange={vi.fn()}
        showFilters
      />,
    );
    rerender(
      <ApplicationsToolbar
        applications={apps}
        search={{ q: 'alan' }}
        onSearchChange={vi.fn()}
        showFilters
      />,
    );
    expect(screen.getByRole('searchbox')).toHaveValue('alan');
  });

  it('clears the search with its button and with Escape', async () => {
    const user = userEvent.setup();
    const onSearchChange = vi.fn();
    render(
      <ApplicationsToolbar
        applications={apps}
        search={{ q: 'qonto' }}
        onSearchChange={onSearchChange}
        showFilters
      />,
    );
    expect(screen.getByRole('searchbox')).toHaveValue('qonto');
    await user.click(screen.getByRole('button', { name: 'Clear search' }));
    expect(onSearchChange).toHaveBeenLastCalledWith({ q: undefined });
    expect(screen.getByRole('searchbox')).toHaveValue('');
    expect(screen.getByRole('searchbox')).toHaveFocus();

    await user.type(screen.getByRole('searchbox'), 'al');
    await user.keyboard('{Escape}');
    expect(screen.getByRole('searchbox')).toHaveValue('');
  });

  it('names the active filters on their buttons', () => {
    render(
      <ApplicationsToolbar
        applications={apps}
        search={{ status: 'sent,interview', interview: 'week' }}
        onSearchChange={vi.fn()}
        showFilters
      />,
    );
    expect(
      screen.getByRole('button', { name: 'Status · 2' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'This week' }),
    ).toBeInTheDocument();
    // The phone-only "Filters" button counts the active filters.
    expect(screen.getByRole('button', { name: 'Filters · 2' })).toHaveAttribute(
      'aria-expanded',
      'false',
    );
  });
});
