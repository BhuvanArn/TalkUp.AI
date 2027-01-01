import type { ApplicationsSearch } from '@/services/applications/filters';
import {
  useApplications,
  useDeleteApplication,
  useUpdateApplicationInterviewAt,
  useUpdateApplicationStatus,
} from '@/services/applications/hooks';
import type { Application } from '@/services/applications/types';
import useTabBarActionStore from '@/stores/useTabBarActionStore';
import { act, cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import toast from 'react-hot-toast';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ApplicationsPage } from './index';

vi.mock('react-hot-toast', () => ({ default: { error: vi.fn() } }));

// The page reads its search from the URL and writes it back through navigate;
// stub that router surface so it renders outside a RouterProvider.
let mockSearch: ApplicationsSearch = {};
const mockNavigate = vi.fn();
vi.mock('@tanstack/react-router', () => ({
  createFileRoute: () => () => ({
    useSearch: () => mockSearch,
    useNavigate: () => mockNavigate,
  }),
  Link: ({ children, to, ...rest }: any) => (
    <a href={to} {...rest}>
      {children}
    </a>
  ),
}));
vi.mock('@/services/applications/hooks');

const app = (
  applicationId: string,
  companyName: string,
  status: Application['status'],
): Application => ({
  applicationId,
  companyName,
  jobTitle: 'Data engineer',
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

const THREE = [
  app('1', 'Qonto', 'sent'),
  app('2', 'Alan', 'interview'),
  app('3', 'Mistral', 'rejected'),
];

const mutation = { mutate: vi.fn(), isPending: false, variables: undefined };

/** Runs the last navigate call's search updater on the current search. */
const lastSearch = () => {
  const { search } = mockNavigate.mock.lastCall![0];
  return search(mockSearch);
};

describe('ApplicationsPage', () => {
  beforeEach(() => {
    mockSearch = {};
    (useApplications as any).mockReturnValue({ data: THREE });
    (useUpdateApplicationStatus as any).mockReturnValue(mutation);
    (useUpdateApplicationInterviewAt as any).mockReturnValue(mutation);
    (useDeleteApplication as any).mockReturnValue(mutation);
  });

  afterEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
  });

  it('has one main heading', () => {
    render(<ApplicationsPage />);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
      'Applications',
    );
  });

  it('names the add button after what the user brings: a job offer', () => {
    render(<ApplicationsPage />);
    expect(
      screen.getByRole('link', { name: 'Add a job offer' }),
    ).toHaveAttribute('href', '/cv-analysis');
    expect(useTabBarActionStore.getState().action).toBeNull();
  });

  it('ignores and clears filters left in the URL under three applications', () => {
    mockSearch = { q: 'zzz', status: 'accepted' };
    (useApplications as any).mockReturnValue({ data: THREE.slice(0, 2) });
    render(<ApplicationsPage />);
    expect(screen.queryByRole('searchbox')).toBeNull();
    expect(screen.getByText('Qonto')).toBeInTheDocument();
    expect(screen.getByText('Alan')).toBeInTheDocument();
    // Cleared, so they don't come back once there are three again.
    expect(lastSearch()).toEqual({});
  });

  it('counts the matches, and clears every filter but the view', async () => {
    const user = userEvent.setup();
    mockSearch = { q: 'qonto', view: 'table' };
    render(<ApplicationsPage />);
    expect(
      screen.getByText(/1 of 3 applications matches “qonto”/),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Clear all' }));
    expect(lastSearch()).toEqual({ view: 'table' });
    expect(mockNavigate.mock.lastCall![0].replace).toBe(true);
  });

  it('offers each single step back when nothing matches', async () => {
    const user = userEvent.setup();
    mockSearch = { q: 'zzz', status: 'sent' };
    render(<ApplicationsPage />);
    expect(screen.getByText('No application matches')).toBeInTheDocument();
    // Only removing the search brings results back ("sent" alone has Qonto),
    // and it says what it brings back.
    expect(
      screen.getByText('brings back 1 application: Qonto'),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Remove the Status filter' }),
    ).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Clear the search' }));
    expect(lastSearch()).toEqual({ status: 'sent' });
  });

  it('shows no result inside the table in the table view', () => {
    mockSearch = { q: 'zzz', status: 'sent', view: 'table' };
    render(<ApplicationsPage />);
    const tables = screen.getAllByRole('table');
    expect(
      within(tables[0]).getByText('No application matches'),
    ).toBeInTheDocument();
  });

  it('folds the Rejected column by default and remembers unfolding it', async () => {
    const user = userEvent.setup();
    render(<ApplicationsPage />);
    expect(screen.queryByText('Mistral')).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Show' }));
    expect(screen.getByText('Mistral')).toBeInTheDocument();
    expect(localStorage.getItem('talkup.applications.rejectedCollapsed')).toBe(
      'false',
    );
    expect(screen.getByRole('button', { name: 'Hide' })).toHaveFocus();
  });

  it('opens Rejected when the search only finds a rejected application', () => {
    mockSearch = { q: 'mistral' };
    render(<ApplicationsPage />);
    expect(screen.getByText('Mistral')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Show' })).toBeNull();
  });

  it('opens Rejected without a Hide button while the filter asks for it', () => {
    mockSearch = { status: 'rejected' };
    render(<ApplicationsPage />);
    expect(screen.getByText('Mistral')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Hide' })).toBeNull();
    expect(localStorage.getItem('talkup.applications.rejectedCollapsed')).toBe(
      null,
    );
  });

  describe('moving a card to the interview step', () => {
    const status = { mutate: vi.fn(), isPending: false, variables: undefined };
    const date = { mutate: vi.fn(), isPending: false, variables: undefined };
    const move = async (to: string) => {
      const user = userEvent.setup();
      (useUpdateApplicationStatus as any).mockReturnValue(status);
      (useUpdateApplicationInterviewAt as any).mockReturnValue(date);
      render(<ApplicationsPage />);
      const card = screen.getAllByTestId('application-card')[0];
      await user.click(
        within(card).getByRole('button', { name: 'Application actions' }),
      );
      await user.click(within(card).getByRole('menuitem', { name: to }));
      return user;
    };

    it('asks for the date, saves it, and gives the focus back to the card', async () => {
      const user = await move('Interview');
      expect(status.mutate.mock.calls[0][0]).toEqual({
        applicationId: '1',
        status: 'interview',
      });
      const dialog = screen.getByRole('dialog', {
        name: 'When is the interview?',
      });
      expect(dialog).toHaveTextContent('Qonto');
      await user.keyboard('08012027{Enter}');
      expect(date.mutate).toHaveBeenCalledExactlyOnceWith({
        applicationId: '1',
        interviewAt: new Date(2027, 7, 1, 12).toISOString(),
      });
      expect(screen.queryByRole('dialog')).toBeNull();
      expect(
        screen.getByRole('button', { name: /^Qonto\s*Data engineer$/ }),
      ).toHaveFocus();
      // The hook reports a refusal by itself, whatever followed.
      vi.mocked(useUpdateApplicationInterviewAt).mock.lastCall![0]!('1');
      expect(toast.error).toHaveBeenCalledExactlyOnceWith(
        'The interview date of Qonto wasn’t saved. Please try again.',
      );
    });

    it('lets the date wait', async () => {
      const user = await move('Interview');
      await user.click(
        screen.getByRole('button', { name: 'I don’t know yet' }),
      );
      expect(screen.queryByRole('dialog')).toBeNull();
      expect(date.mutate).not.toHaveBeenCalled();
    });

    it('stops asking when the move is refused, and says so', async () => {
      await move('Interview');
      act(() => status.mutate.mock.calls[0][1].onError());
      expect(screen.queryByRole('dialog')).toBeNull();
      vi.mocked(useUpdateApplicationStatus).mock.lastCall![0]!('1');
      expect(toast.error).toHaveBeenCalledExactlyOnceWith(
        'The status of Qonto wasn’t saved. Please try again.',
      );
    });

    it('gives the focus to the title when a filter hides the moved card', async () => {
      mockSearch = { status: 'sent' };
      const moved = THREE.map((a) => ({ ...a, status: 'interview' as const }));
      status.mutate.mockImplementationOnce(() =>
        (useApplications as any).mockReturnValue({ data: moved }),
      );
      const user = await move('Interview');
      expect(screen.queryByTestId('application-card')).toBeNull();
      await user.keyboard('{Escape}');
      expect(
        screen.getByRole('heading', { name: 'Applications' }),
      ).toHaveFocus();
    });

    it('does not ask for another step, nor when the date is known', async () => {
      await move('Accepted');
      expect(screen.queryByRole('dialog')).toBeNull();
      cleanup();
      (useApplications as any).mockReturnValue({
        data: [{ ...THREE[0], interviewAt: '2027-01-12T11:00:00.000Z' }],
      });
      await move('Interview');
      expect(status.mutate).toHaveBeenCalledTimes(2);
      expect(screen.queryByRole('dialog')).toBeNull();
    });
  });
});

// Pistes m1-mobile-bis, B: on a phone the add button moves to the tab bar and
// the list opens on what to do next.
describe('ApplicationsPage on a phone', () => {
  beforeEach(() => {
    mockSearch = {};
    (useApplications as any).mockReturnValue({ data: THREE });
    (useUpdateApplicationStatus as any).mockReturnValue(mutation);
    (useUpdateApplicationInterviewAt as any).mockReturnValue(mutation);
    (useDeleteApplication as any).mockReturnValue(mutation);
    vi.spyOn(window, 'matchMedia').mockImplementation(
      (query: string) =>
        ({
          matches: query.includes('48rem'),
          media: query,
          addEventListener: () => {},
          removeEventListener: () => {},
        }) as unknown as MediaQueryList,
    );
  });

  afterEach(() => {
    vi.mocked(window.matchMedia).mockRestore?.();
    vi.clearAllMocks();
    localStorage.clear();
  });

  it('lends "Add a job offer" to the tab bar while it is on screen', () => {
    const { unmount } = render(<ApplicationsPage />);
    expect(
      screen.queryByRole('link', { name: 'Add a job offer' }),
    ).not.toBeInTheDocument();
    expect(useTabBarActionStore.getState().action).toEqual({
      to: '/cv-analysis',
      label: 'Add a job offer',
    });
    unmount();
    expect(useTabBarActionStore.getState().action).toBeNull();
  });

  it('opens on the application to follow up when no interview is set', () => {
    render(<ApplicationsPage />);
    expect(
      screen.getByRole('region', { name: 'Worth a follow-up' }),
    ).toHaveTextContent('Qonto');
  });

  it('lends nothing and shows no next step without applications', () => {
    (useApplications as any).mockReturnValue({ data: [] });
    render(<ApplicationsPage />);
    expect(useTabBarActionStore.getState().action).toBeNull();
    expect(
      screen.queryByRole('region', { name: 'Worth a follow-up' }),
    ).not.toBeInTheDocument();
  });
});
