import type { Application } from '@/services/applications/types';
import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { MobileSearch } from './MobileSearch';

vi.mock('@tanstack/react-router', () => ({
  Link: ({ to, params, children, ...rest }: any) => (
    <a href={to.replace('$applicationId', params?.applicationId)} {...rest}>
      {children}
    </a>
  ),
}));

const make = (
  id: string,
  companyName: string,
  status: Application['status'],
): Application => ({
  applicationId: id,
  companyName,
  jobTitle: 'Front-end developer',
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

const query = vi.hoisted(() => ({
  result: {} as {
    data?: Application[];
    isPending?: boolean;
    isError?: boolean;
  },
}));
vi.mock('@/services/applications/hooks', () => ({
  useApplications: () => query.result,
}));

beforeEach(() => {
  query.result = {
    data: [make('a1', 'Doctolib', 'interview'), make('a2', 'Qonto', 'sent')],
  };
});

// Backlog M1: the phone's search finds an application and opens it.
describe('MobileSearch', () => {
  it('finds applications as you type, and opens one', () => {
    const onClose = vi.fn();
    render(<MobileSearch onClose={onClose} />);
    const dialog = screen.getByRole('dialog', { hidden: true });
    // jsdom has no showModal: the dialog stays closed, so read its label.
    expect(dialog).toHaveAttribute('aria-label', 'Search applications');
    expect(screen.getByText('Type a company, a job title or a name.'));

    const input = screen.getByRole('searchbox', { hidden: true });
    expect(input).toHaveFocus();
    fireEvent.change(input, { target: { value: 'doc' } });
    expect(screen.getByText('1 result out of 2')).toBeInTheDocument();
    const hit = screen.getByRole('link', { name: /Doctolib/, hidden: true });
    expect(hit).toHaveAttribute('href', '/applications/a1/roadmap');
    expect(hit).toHaveTextContent('Interview');
  });

  it('says when nothing matches', () => {
    render(<MobileSearch onClose={vi.fn()} />);
    fireEvent.change(screen.getByRole('searchbox', { hidden: true }), {
      target: { value: 'zzz' },
    });
    expect(screen.getByText('0 results out of 2')).toBeInTheDocument();
    expect(screen.queryAllByRole('link', { hidden: true })).toHaveLength(0);
  });

  // Without the list, "0 results out of 0" would read as an empty account.
  it('says the list is loading, or failed, instead of counting', () => {
    query.result = { isPending: true };
    const { unmount } = render(<MobileSearch onClose={vi.fn()} />);
    fireEvent.change(screen.getByRole('searchbox', { hidden: true }), {
      target: { value: 'doc' },
    });
    expect(screen.getByText('Loading…')).toBeInTheDocument();
    expect(screen.queryByText(/results? out of/)).not.toBeInTheDocument();
    unmount();

    query.result = { isError: true };
    render(<MobileSearch onClose={vi.fn()} />);
    expect(
      screen.getByText(
        "Couldn't load your applications. Please try again in a moment.",
      ),
    ).toBeInTheDocument();
  });

  it('keeps searching the cached list when a refetch fails', () => {
    query.result = {
      data: [make('a1', 'Doctolib', 'interview')],
      isError: true,
    };
    render(<MobileSearch onClose={vi.fn()} />);
    fireEvent.change(screen.getByRole('searchbox', { hidden: true }), {
      target: { value: 'doc' },
    });
    expect(screen.getByText('1 result out of 1')).toBeInTheDocument();
    expect(screen.queryByText(/Couldn't load/)).not.toBeInTheDocument();
  });
});
