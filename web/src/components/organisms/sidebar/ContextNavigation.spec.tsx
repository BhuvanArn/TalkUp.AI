import type {
  Application,
  ApplicationStatus,
} from '@/services/applications/types';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ContextNavigation } from './ContextNavigation';

const useNavigationMock = vi.fn();
const useApplicationsMock = vi.fn();
const navigateMock = vi.fn();
let pathname = '/applications';

vi.mock('@/contexts/NavigationContext', () => ({
  useNavigation: () => useNavigationMock(),
}));

vi.mock('@/services/applications/hooks', () => ({
  useApplications: (options?: { enabled?: boolean }) =>
    useApplicationsMock(options),
}));

vi.mock('@tanstack/react-router', () => ({
  useNavigate: () => navigateMock,
  useRouterState: (options?: {
    select?: (state: { location: { pathname: string } }) => unknown;
  }) => {
    const state = { location: { pathname } };
    return options?.select ? options.select(state) : state;
  },
  Link: ({
    children,
    to,
    onClick,
    className,
  }: {
    children: React.ReactNode;
    to: string;
    onClick?: () => void;
    className?: string;
  }) => (
    <a href={to} onClick={onClick} className={className}>
      {children}
    </a>
  ),
}));

const application = (
  status: ApplicationStatus,
  companyName: string,
  extra: Partial<Application> = {},
): Application => ({
  applicationId: `app-${companyName}`,
  companyName,
  jobTitle: null,
  customName: null,
  status,
  offerUrl: null,
  offerDetails: null,
  cvDetails: null,
  appliedAt: '2026-01-01T00:00:00.000Z',
  interviewAt: null,
  updatedAt: '2026-01-01T00:00:00.000Z',
  matchScore: null,
  matchScoreStatus: 'failed',
  ...extra,
});

const rows: {
  status: ApplicationStatus;
  company: string;
  word: string;
  dotClass: string;
}[] = [
  {
    status: 'sent',
    company: 'Qonto',
    word: 'Sent',
    dotClass: 'bg-status-sent',
  },
  {
    status: 'interview',
    company: 'Alan',
    word: 'Interview',
    dotClass: 'bg-warning',
  },
  {
    status: 'accepted',
    company: 'Doctolib',
    word: 'Accepted',
    dotClass: 'bg-success',
  },
  {
    status: 'rejected',
    company: 'BlaBlaCar',
    word: 'Rejected',
    dotClass: 'bg-error',
  },
];

const mockContext = (applicationId?: string) =>
  useNavigationMock.mockReturnValue({
    contextType: 'application',
    contextData: applicationId ? { applicationId } : {},
  });

describe('ContextNavigation application status', () => {
  beforeEach(() => {
    pathname = '/applications';
    mockContext();
  });

  it.each(rows)(
    'marks $company as $word with $dotClass',
    ({ status, company, word, dotClass }) => {
      // Two rows: below the selector threshold, the list shows every one.
      useApplicationsMock.mockReturnValue({
        data: [application(status, company), application('sent', 'Swile')],
      });
      render(<ContextNavigation />);
      const button = screen.getByRole('button', {
        name: `${company}, ${word}`,
      });
      const dot = button.querySelector('.rounded-full');

      expect(dot).toHaveClass(dotClass);
      expect(dot).not.toHaveClass('bg-accent');
      expect(button).toHaveTextContent(word);
    },
  );

  it('labels a row with the name the user gave it', () => {
    useApplicationsMock.mockReturnValue({
      data: [application('interview', 'Qonto', { customName: 'Qonto · Go' })],
    });
    render(<ContextNavigation />);
    expect(
      screen.getByRole('button', { name: 'Qonto · Go, Interview' }),
    ).toBeInTheDocument();
  });
});

describe('ContextNavigation application selector', () => {
  const apps = [
    application('interview', 'Qonto', {
      customName: 'Qonto · Backend Go',
      jobTitle: 'Backend engineer (Go)',
    }),
    application('sent', 'Alan', { jobTitle: 'Data engineer' }),
    application('accepted', 'Doctolib', { jobTitle: 'Product designer' }),
    application('rejected', 'BlaBlaCar', { jobTitle: 'SRE' }),
  ];

  beforeEach(() => {
    navigateMock.mockClear();
    pathname = '/applications/app-Qonto/roadmap';
    mockContext('app-Qonto');
    useApplicationsMock.mockReturnValue({ data: apps });
  });

  it('shows a counter and the open application instead of the list', () => {
    render(<ContextNavigation />);
    expect(screen.getByText('4 applications')).toBeInTheDocument();
    expect(
      screen.getByRole('button', {
        name: 'Switch application, Qonto · Backend Go',
      }),
    ).toHaveAttribute('aria-expanded', 'false');
    expect(
      screen.queryByRole('button', { name: 'Alan, Sent' }),
    ).not.toBeInTheDocument();
    // The open application's pages stay one click away.
    expect(screen.getByRole('link', { name: /roadmap/i })).toHaveAttribute(
      'href',
      '/applications/app-Qonto/roadmap',
    );
  });

  it('asks to choose when no application is open', () => {
    pathname = '/applications';
    mockContext();
    render(<ContextNavigation />);
    expect(
      screen.getByRole('button', {
        name: 'Switch application, Choose an application',
      }),
    ).toBeInTheDocument();
  });

  it('filters by name or offer title and opens the chosen application', () => {
    render(<ContextNavigation />);
    fireEvent.click(screen.getByRole('button', { name: /Switch application/ }));
    const search = screen.getByRole('combobox', {
      name: 'Search an application',
    });
    expect(search).toHaveFocus();
    expect(screen.getAllByRole('option')).toHaveLength(4);
    // The open application is the selected option.
    expect(screen.getByRole('option', { selected: true })).toHaveTextContent(
      'Qonto · Backend Go',
    );

    fireEvent.change(search, { target: { value: 'data' } });
    const options = screen.getAllByRole('option');
    expect(options).toHaveLength(1);
    expect(options[0]).toHaveTextContent('Alan');
    expect(options[0]).toHaveTextContent('Sent · Data engineer');
    expect(
      screen.getByText('1 of 4', { selector: '[aria-live]' }),
    ).toBeInTheDocument();

    fireEvent.keyDown(search, { key: 'Enter' });
    expect(navigateMock).toHaveBeenCalledWith({
      to: '/applications/$applicationId/roadmap',
      params: { applicationId: 'app-Alan' },
    });
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
  });

  it('keeps the page you are on when switching', () => {
    pathname = '/applications/app-Qonto/simulations';
    render(<ContextNavigation />);
    fireEvent.click(screen.getByRole('button', { name: /Switch application/ }));
    fireEvent.click(screen.getByRole('option', { name: /Doctolib/ }));
    expect(navigateMock).toHaveBeenCalledWith({
      to: '/applications/$applicationId/simulations',
      params: { applicationId: 'app-Doctolib' },
    });
  });

  it('keeps analytics when switching from analytics', () => {
    pathname = '/applications/app-Qonto/analytics';
    render(<ContextNavigation />);
    fireEvent.click(screen.getByRole('button', { name: /Switch application/ }));
    fireEvent.click(screen.getByRole('option', { name: /Alan/ }));
    expect(navigateMock).toHaveBeenCalledWith({
      to: '/applications/$applicationId/analytics',
      params: { applicationId: 'app-Alan' },
    });
  });

  it('shows the selector from 3 applications, the list below', () => {
    useApplicationsMock.mockReturnValue({ data: apps.slice(0, 3) });
    const { unmount } = render(<ContextNavigation />);
    expect(screen.getByText('3 applications')).toBeInTheDocument();
    unmount();

    useApplicationsMock.mockReturnValue({ data: apps.slice(0, 2) });
    render(<ContextNavigation />);
    expect(
      screen.queryByRole('button', { name: /Switch application/ }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Alan, Sent' }),
    ).toBeInTheDocument();
  });

  it('moves through the results with the arrow keys', () => {
    render(<ContextNavigation />);
    fireEvent.click(screen.getByRole('button', { name: /Switch application/ }));
    const search = screen.getByRole('combobox');
    fireEvent.keyDown(search, { key: 'ArrowDown' });
    fireEvent.keyDown(search, { key: 'ArrowDown' });
    const active = search.getAttribute('aria-activedescendant');
    expect(document.getElementById(active ?? '')).toHaveTextContent('Doctolib');
    fireEvent.keyDown(search, { key: 'End' });
    fireEvent.keyDown(search, { key: 'ArrowDown' });
    expect(
      document.getElementById(
        search.getAttribute('aria-activedescendant') ?? '',
      ),
    ).toHaveTextContent('Qonto · Backend Go');
  });

  it('says when nothing matches, and folds back on Escape', () => {
    render(<ContextNavigation />);
    const trigger = screen.getByRole('button', { name: /Switch application/ });
    fireEvent.click(trigger);
    const search = screen.getByRole('combobox');
    fireEvent.change(search, { target: { value: 'datadog' } });
    expect(screen.queryAllByRole('option')).toHaveLength(0);
    // Said once, by the panel's live region.
    expect(
      screen.getByText('No application matches “datadog”.', {
        selector: '[aria-live]',
      }),
    ).toBeInTheDocument();
    fireEvent.keyDown(search, { key: 'Enter' });
    expect(navigateMock).not.toHaveBeenCalled();

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
  });

  it('links to all applications from the panel', () => {
    render(<ContextNavigation />);
    fireEvent.click(screen.getByRole('button', { name: /Switch application/ }));
    const panel = screen.getByRole('listbox').parentElement as HTMLElement;
    expect(
      within(panel).getByRole('link', { name: 'All applications' }),
    ).toHaveAttribute('href', '/applications');
  });

  it('keeps the short status bars in the collapsed sidebar', () => {
    render(<ContextNavigation isCollapsed />);
    expect(screen.queryByText('4 applications')).not.toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Alan, Sent' }),
    ).toBeInTheDocument();
  });
});
