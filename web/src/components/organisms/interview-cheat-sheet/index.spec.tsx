import { useApplications, useRoadmap } from '@/services/applications/hooks';
import { getUserNotes } from '@/services/notes/http';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import InterviewCheatSheet from './index';

vi.mock('@/services/applications/hooks', () => ({
  useApplications: vi.fn(),
  useRoadmap: vi.fn(),
}));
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
  updated_at: '2026-12-01T10:00:00Z',
  ...over,
});

const setApplication = (value: unknown) =>
  vi.mocked(useApplications).mockReturnValue({
    data: value ? [value] : [],
  } as unknown as ReturnType<typeof useApplications>);

const setPoints = (points: unknown[]) =>
  vi.mocked(useRoadmap).mockReturnValue({
    data: { talking_points: points },
  } as unknown as ReturnType<typeof useRoadmap>);

const section = (name: string) =>
  screen.getByRole('heading', { name }).closest('details')!;

function renderSheet(props = {}) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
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
        updated_at: new Date(Date.now() - 3 * 86_400_000).toISOString(),
      }),
    ] as Awaited<ReturnType<typeof getUserNotes>>);
    renderSheet();

    expect(await screen.findByText('Note past · 3d ago')).toBeInTheDocument();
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

  it('shows the talking points that are not hidden', () => {
    setPoints([
      { mission: 'Payments', angle: 'Say how you migrated.', hidden: false },
      { mission: 'On call', angle: 'Hidden angle', hidden: true },
    ]);
    renderSheet();

    expect(screen.getByText('Say how you migrated.')).toBeVisible();
    expect(screen.queryByText('Hidden angle')).not.toBeInTheDocument();
  });

  it('folds the CV and the offer', () => {
    renderSheet();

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

  it('leaves out what an older application misses', () => {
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

    expect(screen.queryByText('Your CV')).not.toBeInTheDocument();
    expect(
      within(section('The job offer')).getByText('Go'),
    ).toBeInTheDocument();
  });

  it('asks for nothing before it is opened, then keeps what it shows', async () => {
    const view = renderSheet({ active: false });
    expect(getUserNotes).not.toHaveBeenCalled();
    expect(useApplications).not.toHaveBeenCalled();

    view.update({ active: true });
    expect(await screen.findByText('Your CV')).toBeInTheDocument();
    expect(getUserNotes).toHaveBeenCalledOnce();

    view.update({ active: false });
    expect(screen.getByText('Your CV')).toBeInTheDocument();
  });

  it('never has a missing path generated', () => {
    setApplication({ ...application, matchScoreStatus: 'failed' });
    renderSheet();
    expect(useRoadmap).toHaveBeenLastCalledWith('a1', { enabled: false });
  });

  it('says when the notes cannot load, and still shows the rest', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.mocked(getUserNotes).mockRejectedValue(new Error('offline'));
    renderSheet();

    expect(
      await screen.findByText('Some of your prep could not be loaded.'),
    ).toBeInTheDocument();
    expect(screen.getByText('Your CV')).toBeInTheDocument();
  });

  it('does not say there is nothing when the application cannot load', async () => {
    vi.mocked(useApplications).mockReturnValue({
      isLoadingError: true,
    } as unknown as ReturnType<typeof useApplications>);
    renderSheet();

    expect(
      await screen.findByText('Some of your prep could not be loaded.'),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Nothing to show yet/)).not.toBeInTheDocument();
  });

  it('leaves the turn line the only live region of the room', async () => {
    setApplication(undefined);
    renderSheet();
    expect(screen.getByText('Loading your prep…')).toBeInTheDocument();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    await screen.findByText(/Nothing to show yet/);
  });

  it('says what to do when there is nothing', async () => {
    setApplication(undefined);
    renderSheet();
    expect(await screen.findByText(/Nothing to show yet/)).toBeInTheDocument();
  });
});
