import { fetchApplications, fetchRoadmap } from '@/services/applications/http';
import { getUserNotes } from '@/services/notes/http';
import {
  QueryClient,
  QueryClientProvider,
  onlineManager,
} from '@tanstack/react-query';
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import InterviewCheatSheet from './index';

// Only the requests: the queries, and when they run, are the real ones.
vi.mock('@/services/applications/http');
vi.mock('@/services/notes/http', () => ({ getUserNotes: vi.fn() }));

const application = {
  applicationId: 'a1',
  matchScoreStatus: 'ready',
  cvDetails: {
    desired_job: null,
    resume: 'Two years as an apprentice.',
    experiences: [
      {
        title: 'Backend developer',
        company: 'Alan',
        description: 'NestJS API',
        duration: '2 years',
      },
      { title: null, company: null, description: null, duration: null },
    ],
    education: [],
    technical_skills: ['NestJS', 'PostgreSQL'],
    languages: [{ language: 'English', level: 'C1' }],
  },
  offerDetails: {
    company_description: null,
    missions: ['Run the payments schema'],
    required_skills: ['Go'],
  },
};

const note = (id: string, over = {}) => ({
  note_id: id,
  title: `Note ${id}`,
  content: `<p>Content of ${id}</p>`,
  interview_id: null,
  application_id: 'a1',
  created_at: '2026-12-01T10:00:00Z',
  updated_at: '2026-12-01T10:00:00Z',
  ...over,
});

const setApplication = (value: unknown) =>
  vi
    .mocked(fetchApplications)
    .mockResolvedValue((value ? [value] : []) as never);

const setPoints = (points: unknown[]) =>
  vi
    .mocked(fetchRoadmap)
    .mockResolvedValue({ talking_points: points } as never);

const section = (name: string) =>
  screen.getByRole('heading', { name }).closest('details')!;

const newClient = () =>
  new QueryClient({ defaultOptions: { queries: { retry: false } } });

function renderSheet(props = {}, client = newClient()) {
  const ui = (over = {}) => (
    <QueryClientProvider client={client}>
      <InterviewCheatSheet
        applicationId="a1"
        interviewId="now"
        active
        {...props}
        {...over}
      />
    </QueryClientProvider>
  );
  const view = render(ui());
  return { ...view, update: (over: object) => view.rerender(ui(over)) };
}

describe('InterviewCheatSheet', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    setApplication(application);
    setPoints([]);
    vi.mocked(getUserNotes).mockResolvedValue([]);
  });

  afterEach(() => onlineManager.setOnline(true));

  it('shows the notes on the application, favourites then newest first', async () => {
    vi.mocked(getUserNotes).mockResolvedValue([
      note('older'),
      note('newer', { updated_at: '2026-12-02T10:00:00Z' }),
      note('favourite', { is_favorite: true }),
      note('blank', { content: '<p></p>' }),
    ] as Awaited<ReturnType<typeof getUserNotes>>);
    renderSheet();

    await screen.findByText('Content of newer');
    expect(section('Your notes')).toHaveAttribute('open');
    expect(screen.getAllByRole('article').map((el) => el.textContent)).toEqual([
      'Note favouriteContent of favourite',
      'Note newerContent of newer',
      'Note olderContent of older',
    ]);
    expect(getUserNotes).toHaveBeenCalledWith({ applicationId: 'a1' });
  });

  it('folds the notes of past simulations, dated, without the one being written', async () => {
    vi.mocked(getUserNotes).mockResolvedValue([
      note('current', { interview_id: 'now' }),
      note('past', {
        interview_id: 'old',
        created_at: new Date(Date.now() - 3 * 86_400_000).toISOString(),
        updated_at: new Date().toISOString(),
      }),
      note('last', {
        interview_id: 'last',
        created_at: new Date(Date.now() - 2 * 86_400_000).toISOString(),
      }),
    ] as Awaited<ReturnType<typeof getUserNotes>>);
    renderSheet();

    await screen.findByText('Content of past');
    expect(
      screen
        .getAllByRole('article', { hidden: true })
        .map((el) => el.querySelector('h3')!.textContent),
    ).toEqual(['Note last · 2d ago', 'Note past · 3d ago']);
    expect(section('Notes from past simulations')).not.toHaveAttribute('open');
    expect(screen.queryByText('Content of current')).not.toBeInTheDocument();
    expect(screen.queryByText('Your notes')).not.toBeInTheDocument();
  });

  it('keeps no link or script of a note', async () => {
    vi.mocked(getUserNotes).mockResolvedValue([
      note('n', {
        content:
          '<p>See <a href="https://example.test">the offer</a><img src="x" onerror="alert(1)"></p>',
      }),
    ] as Awaited<ReturnType<typeof getUserNotes>>);
    const { container } = renderSheet();

    expect(await screen.findByText(/the offer/)).toBeInTheDocument();
    expect(container.querySelector('a, img')).toBeNull();
  });

  it('shows the talking points that are not hidden', async () => {
    setPoints([
      { mission: 'Payments', angle: 'Say how you migrated.', hidden: false },
      { mission: 'On call', angle: 'Hidden angle', hidden: true },
    ]);
    renderSheet();

    expect(await screen.findByText('Say how you migrated.')).toBeVisible();
    expect(screen.queryByText('Hidden angle')).not.toBeInTheDocument();
  });

  it('folds the CV and the offer', async () => {
    renderSheet();
    await screen.findByText('Your CV');

    const cv = section('Your CV');
    expect(cv).not.toHaveAttribute('open');
    expect(within(cv).getAllByRole('listitem', { hidden: true })).toHaveLength(
      1,
    );
    expect(
      within(cv).getByText('Backend developer · Alan'),
    ).toBeInTheDocument();
    expect(within(cv).getByText('NestJS, PostgreSQL')).toBeInTheDocument();
    expect(within(cv).getByText('English (C1)')).toBeInTheDocument();
    expect(screen.getByText('Run the payments schema')).toBeInTheDocument();
  });

  it('leaves out what an older application misses', async () => {
    setApplication({
      ...application,
      cvDetails: {
        ...application.cvDetails,
        resume: null,
        experiences: [{ title: null, company: null }],
        education: null,
        technical_skills: null,
        languages: null,
      },
      offerDetails: { required_skills: ['Go'] },
    });
    renderSheet();

    await screen.findByText('The job offer');
    expect(screen.queryByText('Your CV')).not.toBeInTheDocument();
    expect(
      within(section('The job offer')).getByText('Go'),
    ).toBeInTheDocument();
  });

  it('keeps what it can read of an offer stored with an odd shape', async () => {
    setApplication({
      ...application,
      cvDetails: null,
      offerDetails: {
        missions: [{ title: 'Payments' }, 'Run the schema', null],
        required_skills: 'Go, Rust',
      },
    });
    renderSheet();

    await screen.findByText('The job offer');
    const offer = within(section('The job offer'));
    expect(
      offer
        .getAllByRole('listitem', { hidden: true })
        .map((el) => el.innerHTML),
    ).toEqual(['Run the schema']);
    expect(offer.getByText('Go, Rust')).toBeInTheDocument();
  });

  it('keeps the rest of the tab when the CV cannot be read', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    setApplication({
      ...application,
      cvDetails: {
        ...application.cvDetails,
        experiences: [{ title: 'Developer', description: { text: 'API' } }],
      },
    });
    renderSheet();

    expect(
      await screen.findByText('Some of your prep could not be loaded.'),
    ).toBeInTheDocument();
    expect(screen.getByText('The job offer')).toBeInTheDocument();
  });

  it('asks for nothing before it is opened, then keeps what it shows', async () => {
    const view = renderSheet({ active: false });
    expect(getUserNotes).not.toHaveBeenCalled();
    expect(fetchApplications).not.toHaveBeenCalled();

    view.update({ active: true });
    expect(await screen.findByText('Your CV')).toBeInTheDocument();
    expect(getUserNotes).toHaveBeenCalledOnce();

    view.update({ active: false });
    expect(screen.getByText('Your CV')).toBeInTheDocument();
  });

  it.each(['pending', 'failed'])(
    'does not ask for a path that is %s: the call would generate it',
    async (matchScoreStatus) => {
      setApplication({ ...application, matchScoreStatus });
      renderSheet();
      await screen.findByText('Your CV');
      expect(fetchRoadmap).not.toHaveBeenCalled();
    },
  );

  it('does not offer to try again a path the roadmap page could not get', async () => {
    const client = newClient();
    await client
      .fetchQuery({
        queryKey: ['roadmap', 'a1'],
        queryFn: () => Promise.reject(new Error('generation')),
      })
      .catch(() => {});
    setApplication({ ...application, matchScoreStatus: 'failed' });
    renderSheet({}, client);

    await screen.findByText('Your CV');
    await waitFor(() =>
      expect(screen.queryByText('Loading your prep…')).not.toBeInTheDocument(),
    );
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    expect(fetchRoadmap).not.toHaveBeenCalled();
  });

  it.each([
    ['notes', getUserNotes, 'Your CV'],
    ['path', fetchRoadmap, 'Your CV'],
    ['application', fetchApplications, 'Your notes'],
  ])(
    'says when the %s cannot load, shows the rest, and tries again',
    async (_, request, rest) => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
      vi.mocked(getUserNotes).mockResolvedValue([note('n')] as never);
      setPoints([{ mission: 'Payments', angle: 'An angle', hidden: false }]);
      vi.mocked(request).mockRejectedValueOnce(new Error('server'));
      const { container } = renderSheet();

      const failed = 'Some of your prep could not be loaded.';
      expect(await screen.findByText(failed)).toBeInTheDocument();
      expect(screen.getByText(rest)).toBeInTheDocument();

      const retry = screen.getByRole('button', { name: 'Retry' });
      retry.focus();
      fireEvent.click(retry);
      expect(container.firstChild).toHaveFocus();
      await waitFor(() =>
        expect(screen.queryByText(failed)).not.toBeInTheDocument(),
      );
      for (const text of ['Content of n', 'An angle', 'Your CV']) {
        expect(await screen.findByText(text)).toBeInTheDocument();
      }
    },
  );

  it('waits for the network instead of saying there is nothing', async () => {
    onlineManager.setOnline(false);
    renderSheet();
    expect(await screen.findByText('Loading your prep…')).toBeInTheDocument();
    expect(screen.queryByText(/Nothing to show yet/)).not.toBeInTheDocument();
  });

  it('leaves the turn line the only live region of the room', async () => {
    setApplication(undefined);
    renderSheet();
    expect(screen.getByText('Loading your prep…')).toBeInTheDocument();
    await screen.findByText(/Nothing to show yet/);
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });
});
