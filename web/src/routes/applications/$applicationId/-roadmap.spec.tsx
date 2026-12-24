import { AuthProvider } from '@/contexts/AuthContext';
import {
  useApplicationSimulations,
  useApplications,
  useRegenerateRoadmap,
  useRoadmap,
  useUpdateRoadmapTopic,
  useUpdateTalkingPoint,
} from '@/services/applications/hooks';
import useTaliStore from '@/stores/useTaliStore';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRouter,
} from '@tanstack/react-router';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { RoadmapPage } from './roadmap';

vi.mock('@/utils/auth.guards', () => ({
  createAuthGuard: vi.fn(() => () => Promise.resolve()),
}));

// Authed-page trap: never let the test hit /users/me for real (a live call
// would 401 and cascade into the login redirect).
vi.mock('@/services/users/http', () => ({
  fetchMyProfile: vi.fn().mockResolvedValue({ username: 'alice' }),
  updateMyProfile: vi.fn(),
  deleteMyAccount: vi.fn(),
}));

vi.mock('@/services/applications/hooks', () => ({
  useApplications: vi.fn(),
  useApplicationSimulations: vi.fn(),
  useUpdateRoadmapTopic: vi.fn(),
  useRoadmap: vi.fn(),
  useRegenerateRoadmap: vi.fn(),
  useUpdateTalkingPoint: vi.fn(),
  useUpdateApplicationInterviewAt: vi.fn(() => ({ mutate: vi.fn() })),
  useRenameApplication: vi.fn(() => ({
    mutate: vi.fn(),
    reset: vi.fn(),
    isPending: false,
    isError: false,
  })),
}));

const application = {
  applicationId: 'app-1',
  companyName: 'Datadog',
  jobTitle: 'SRE',
  status: 'sent' as const,
  offerUrl: 'https://example.com/job',
  offerDetails: null,
  cvDetails: {
    desired_job: 'Reliability Engineer',
    resume: 'Infra-focused.',
    experiences: [],
    education: [],
    technical_skills: ['Kubernetes'],
    languages: [],
  },
  appliedAt: '2026-07-09T00:00:00.000Z',
  interviewAt: null,
  updatedAt: '2026-07-09T00:00:00.000Z',
};

const roadmap = {
  match_score: 62,
  summary: 'Close the Kubernetes gap.',
  topics: [
    {
      title: 'Kubernetes fundamentals',
      priority: 'HIGH' as const,
      rationale: 'Required by the offer, absent from the CV.',
      gap: true,
      actions: ['Deploy one service on a local cluster.'],
      question: 'What happens when a pod dies?',
      ready: false,
    },
  ],
  strengths: [{ title: 'Linux', evidence: 'Six years of operations.' }],
  talking_points: [],
};

const mockRegenerate = vi.fn();
const mockUpdateTalkingPoint = vi.fn();
const mockUpdateTopic = vi.fn();

const withPoints = {
  ...roadmap,
  talking_points: [
    {
      mission: 'Own the deployment pipeline',
      angle: "You've run GitHub Actions, so you'd start there.",
      understood: false,
      hidden: false,
    },
  ],
};

// Contingency (per brief): the mini route tree only contains the roadmap
// route, and router.load() would not match the nested
// /applications/app-1/roadmap path from a bare createFileRoute tree here.
// Render RoadmapPage directly through a root route instead.
const router = createRouter({
  routeTree: createRootRoute({
    component: () => <RoadmapPage applicationId="app-1" />,
  }),
  history: createMemoryHistory(),
});

const renderWithProviders = (component: React.ReactElement) => {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <AuthProvider>{component}</AuthProvider>
    </QueryClientProvider>,
  );
};

describe('ApplicationRoadmap (roadmap page)', () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    vi.mocked(useApplications).mockReturnValue({
      data: [application],
      isLoading: false,
    } as unknown as ReturnType<typeof useApplications>);
    vi.mocked(useRoadmap).mockReturnValue({
      data: roadmap,
      isLoading: false,
      isError: false,
    } as unknown as ReturnType<typeof useRoadmap>);
    vi.mocked(useRegenerateRoadmap).mockReturnValue({
      mutate: mockRegenerate,
      isPending: false,
    } as unknown as ReturnType<typeof useRegenerateRoadmap>);
    vi.mocked(useUpdateTalkingPoint).mockReturnValue({
      mutate: mockUpdateTalkingPoint,
      saveFailed: false,
    } as unknown as ReturnType<typeof useUpdateTalkingPoint>);
    vi.mocked(useUpdateRoadmapTopic).mockReturnValue({
      mutate: mockUpdateTopic,
      failed: [],
    } as unknown as ReturnType<typeof useUpdateRoadmapTopic>);
    vi.mocked(useApplicationSimulations).mockReturnValue({
      data: [],
    } as unknown as ReturnType<typeof useApplicationSimulations>);
    useTaliStore.setState({ isOpen: false, draft: '' });

    await act(async () => {
      await router.load();
    });
  });

  it('renders heading, summary, path and gauge in the ready state', async () => {
    renderWithProviders(<RouterProvider router={router} />);
    expect(
      await screen.findByRole('heading', { name: /SRE at Datadog/i }),
    ).toBeInTheDocument();
    expect(screen.getByText('Close the Kubernetes gap.')).toBeInTheDocument();
    expect(screen.getByText('Kubernetes fundamentals')).toBeInTheDocument();
    expect(screen.getByText('62%')).toBeInTheDocument();
    expect(screen.getByTestId('roadmap-score-card')).toBeInTheDocument();
    expect(screen.getByText('Partial match')).toBeInTheDocument();
  });

  it('points the CTAs at the simulation and notes routes', async () => {
    renderWithProviders(<RouterProvider router={router} />);
    const simLink = await screen.findByRole('link', {
      name: /start simulation/i,
    });
    expect(simLink).toHaveAttribute('href', '/applications/app-1/simulations');
    // "My notes" deep-links to this application's scoped notes view (#196).
    expect(screen.getByRole('link', { name: /my notes/i })).toHaveAttribute(
      'href',
      '/notes?applicationId=app-1',
    );
  });

  it('renders the loading state', async () => {
    vi.mocked(useRoadmap).mockReturnValue({
      data: undefined,
      isLoading: true,
      isError: false,
    } as unknown as ReturnType<typeof useRoadmap>);
    renderWithProviders(<RouterProvider router={router} />);
    // What is known shows for real; the AI's work is announced once.
    expect(await screen.findByRole('status')).toHaveTextContent(
      'We are building your preparation path from your CV and the Datadog offer.',
    );
    expect(screen.getByText('SRE at Datadog')).toBeInTheDocument();
    expect(
      within(screen.getByTestId('roadmap-score-card')).getByText('Scoring…'),
    ).not.toHaveAttribute('aria-hidden');
    expect(screen.getByTestId('roadmap-path-loading')).toHaveTextContent(
      'The gaps between your CV and the offer',
    );
    expect(screen.getByText('Your interview')).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /regenerate/i }),
    ).not.toBeInTheDocument();
  });

  const loadingRoadmap = {
    data: undefined,
    isLoading: true,
    isError: false,
  } as unknown as ReturnType<typeof useRoadmap>;
  const failedRoadmap = {
    data: undefined,
    isLoading: false,
    isError: true,
  } as unknown as ReturnType<typeof useRoadmap>;
  const failedWith = (error: object) =>
    ({
      ...failedRoadmap,
      error: Object.assign(new Error(), { isAxiosError: true, ...error }),
    }) as unknown as ReturnType<typeof useRoadmap>;
  const withApplication = (fields: object) =>
    vi.mocked(useApplications).mockReturnValue({
      data: [{ ...application, ...fields }],
      isLoading: false,
    } as unknown as ReturnType<typeof useApplications>);
  const secondsAgo = (seconds: number) =>
    new Date(Date.now() - seconds * 1000).toISOString();
  const scoreCard = async () =>
    within(await screen.findByTestId('roadmap-score-card'));

  it('says how long is left while the path is written, counted from the creation', async () => {
    vi.mocked(useRoadmap).mockReturnValue(loadingRoadmap);
    withApplication({ matchScoreStatus: 'pending', appliedAt: secondsAgo(15) });
    renderWithProviders(<RouterProvider router={router} />);
    expect(
      (await scoreCard()).getByText('About 30 seconds'),
    ).not.toHaveAttribute('aria-hidden');
    expect(screen.getByRole('status')).toHaveTextContent(
      'The Datadog offer and your CV have been read.',
    );
  });

  it('starts the count at the opening for an older application', async () => {
    vi.mocked(useRoadmap).mockReturnValue(loadingRoadmap);
    withApplication({ matchScoreStatus: 'failed' });
    renderWithProviders(<RouterProvider router={router} />);
    expect(
      (await scoreCard()).getByText('About 40 seconds'),
    ).not.toHaveAttribute('aria-hidden');
  });

  it('gives no duration for a finished path, nor with nothing to write', async () => {
    vi.mocked(useRoadmap).mockReturnValue(loadingRoadmap);
    withApplication({ matchScoreStatus: 'ready' });
    const { unmount } = renderWithProviders(<RouterProvider router={router} />);
    expect((await scoreCard()).getByText('Scoring…')).not.toHaveAttribute(
      'aria-hidden',
    );
    unmount();

    withApplication({ matchScoreStatus: 'failed', cvDetails: null });
    renderWithProviders(<RouterProvider router={router} />);
    expect((await scoreCard()).getByText('Scoring…')).not.toHaveAttribute(
      'aria-hidden',
    );
  });

  it('says the application is saved when the path could not be written', async () => {
    vi.mocked(useRoadmap).mockReturnValue(
      failedWith({ response: { status: 502 } }),
    );
    withApplication({ matchScoreStatus: 'pending' });
    renderWithProviders(<RouterProvider router={router} />);
    expect(
      await screen.findByText(
        'The path could not be written. Your application is saved.',
      ),
    ).toBeInTheDocument();
    expect(screen.getByText('About 40 seconds')).toBeInTheDocument();
  });

  it('does not say the writing failed when only the network dropped', async () => {
    vi.mocked(useRoadmap).mockReturnValue(failedWith({ code: 'ERR_NETWORK' }));
    withApplication({ matchScoreStatus: 'pending' });
    renderWithProviders(<RouterProvider router={router} />);
    expect(
      await screen.findByText('Could not load your preparation path.'),
    ).toBeInTheDocument();
  });

  it('waits the same way during a retry, counted from the click', async () => {
    vi.mocked(useRoadmap).mockReturnValue(failedRoadmap);
    withApplication({ matchScoreStatus: 'failed', appliedAt: secondsAgo(100) });
    vi.mocked(useRegenerateRoadmap).mockReturnValue({
      mutate: mockRegenerate,
      isPending: true,
      submittedAt: Date.now(),
    } as unknown as ReturnType<typeof useRegenerateRoadmap>);
    renderWithProviders(<RouterProvider router={router} />);
    expect(
      (await scoreCard()).getByText('About 40 seconds'),
    ).not.toHaveAttribute('aria-hidden');
    expect(screen.getByTestId('roadmap-path-loading')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /retry/i })).toBeNull();
  });

  it('renders the error state and retries via regenerate', async () => {
    vi.mocked(useRoadmap).mockReturnValue({
      data: undefined,
      isLoading: false,
      isError: true,
    } as unknown as ReturnType<typeof useRoadmap>);
    renderWithProviders(<RouterProvider router={router} />);
    const retry = await screen.findByRole('button', { name: /retry/i });
    fireEvent.click(retry);
    expect(mockRegenerate).toHaveBeenCalled();
  });

  it('surfaces a regenerate failure from the error state', async () => {
    vi.mocked(useRoadmap).mockReturnValue({
      data: undefined,
      isLoading: false,
      isError: true,
    } as unknown as ReturnType<typeof useRoadmap>);
    vi.mocked(useRegenerateRoadmap).mockReturnValue({
      mutate: mockRegenerate,
      isPending: false,
      isError: true,
    } as unknown as ReturnType<typeof useRegenerateRoadmap>);
    renderWithProviders(<RouterProvider router={router} />);
    expect(
      await screen.findByText(/couldn't regenerate — try again in a minute/i),
    ).toBeInTheDocument();
  });

  it('renders the empty state when there is nothing to analyze', async () => {
    vi.mocked(useRoadmap).mockReturnValue({
      data: { match_score: 0, summary: '', topics: [] },
      isLoading: false,
      isError: false,
    } as unknown as ReturnType<typeof useRoadmap>);
    renderWithProviders(<RouterProvider router={router} />);
    expect(
      await screen.findByRole('heading', { name: 'No path yet' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: 'Create an application' }),
    ).toHaveAttribute('href', '/cv-analysis');
    expect(screen.queryByTestId('roadmap-score-card')).toBeNull();
  });

  it('offers a regenerate CTA when an offer was analyzed but the roadmap is empty', async () => {
    vi.mocked(useApplications).mockReturnValue({
      data: [{ ...application, offerDetails: { job_title: 'SRE' } }],
      isLoading: false,
    } as unknown as ReturnType<typeof useApplications>);
    vi.mocked(useRoadmap).mockReturnValue({
      data: { match_score: 0, summary: '', topics: [] },
      isLoading: false,
      isError: false,
    } as unknown as ReturnType<typeof useRoadmap>);
    renderWithProviders(<RouterProvider router={router} />);
    expect(
      await screen.findByText(/couldn't build a path from this offer yet/i),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('heading', { name: 'No path yet' }),
    ).not.toBeInTheDocument();
  });

  it('keeps the roadmap on screen when a reload fails', async () => {
    vi.mocked(useRoadmap).mockReturnValue({
      data: withPoints,
      isLoading: false,
      isError: true,
    } as unknown as ReturnType<typeof useRoadmap>);
    renderWithProviders(<RouterProvider router={router} />);
    expect(
      await screen.findByText('Own the deployment pipeline'),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /retry/i }),
    ).not.toBeInTheDocument();
  });

  it('offers no regenerate once the roadmap is ready', async () => {
    renderWithProviders(<RouterProvider router={router} />);
    await screen.findByText('Kubernetes fundamentals');
    expect(
      screen.queryByRole('button', { name: /regenerate/i }),
    ).not.toBeInTheDocument();
  });

  it('shows no talking points section when the roadmap has none', async () => {
    renderWithProviders(<RouterProvider router={router} />);
    await screen.findByText('Kubernetes fundamentals');
    expect(
      screen.queryByRole('heading', { name: /talking points/i }),
    ).not.toBeInTheDocument();
    expect(screen.queryByRole('tab')).not.toBeInTheDocument();
  });

  it('shows the talking points under the path, without tabs', async () => {
    vi.mocked(useRoadmap).mockReturnValue({
      data: withPoints,
      isLoading: false,
      isError: false,
    } as unknown as ReturnType<typeof useRoadmap>);

    renderWithProviders(<RouterProvider router={router} />);

    await screen.findByText('Kubernetes fundamentals');
    expect(
      screen.getByRole('heading', { name: /talking points/i }),
    ).toBeInTheDocument();
    expect(screen.getByText('Own the deployment pipeline')).toBeInTheDocument();
    expect(screen.queryByRole('tab')).not.toBeInTheDocument();
  });

  it.each([
    ['sends to the points on the day of the interview', false],
    ['does not send to points that are all hidden', true],
  ])('%s', async (_, hidden) => {
    vi.mocked(useApplications).mockReturnValue({
      data: [{ ...application, interviewAt: new Date().toISOString() }],
      isLoading: false,
    } as unknown as ReturnType<typeof useApplications>);
    vi.mocked(useRoadmap).mockReturnValue({
      data: {
        ...withPoints,
        talking_points: [{ ...withPoints.talking_points[0], hidden }],
      },
      isLoading: false,
      isError: false,
    } as unknown as ReturnType<typeof useRoadmap>);
    renderWithProviders(<RouterProvider router={router} />);

    expect(
      await screen.findByRole('heading', { name: /^It’s today:/ }),
    ).toBeInTheDocument();
    expect(
      screen.queryAllByRole('button', { name: 'Go over your talking points' }),
    ).toHaveLength(hidden ? 0 : 2);
  });

  it('saves "Got it" for the point', async () => {
    vi.mocked(useRoadmap).mockReturnValue({
      data: withPoints,
      isLoading: false,
      isError: false,
    } as unknown as ReturnType<typeof useRoadmap>);

    renderWithProviders(<RouterProvider router={router} />);
    fireEvent.click(await screen.findByRole('button', { name: /got it/i }));
    expect(mockUpdateTalkingPoint).toHaveBeenCalledWith({
      mission: 'Own the deployment pipeline',
      understood: true,
    });
  });

  it('opens Tali with the question about the point written', async () => {
    vi.mocked(useRoadmap).mockReturnValue({
      data: withPoints,
      isLoading: false,
      isError: false,
    } as unknown as ReturnType<typeof useRoadmap>);
    useTaliStore.setState({ draft: 'My own question' });

    renderWithProviders(<RouterProvider router={router} />);
    fireEvent.click(await screen.findByRole('button', { name: /see more/i }));
    const section = screen.getByRole('region', { name: /talking points/i });
    fireEvent.click(
      within(section).getByRole('button', { name: /prepare with tali/i }),
    );

    const { isOpen, draft } = useTaliStore.getState();
    expect(isOpen).toBe(true);
    expect(draft).toBe(
      'My own question\n\nHelp me prepare this talking point for my interview: "Own the deployment pipeline".',
    );
  });

  it('opens Tali with the likely question of the step', async () => {
    renderWithProviders(<RouterProvider router={router} />);
    fireEvent.click(
      await screen.findByRole('button', { name: /prepare with tali/i }),
    );

    const { isOpen, draft } = useTaliStore.getState();
    expect(isOpen).toBe(true);
    expect(draft).toContain('Kubernetes fundamentals');
    expect(draft).toContain('What happens when a pod dies?');
  });

  it('saves the step marked ready', async () => {
    renderWithProviders(<RouterProvider router={router} />);
    fireEvent.click(await screen.findByRole('button', { name: /i’m ready/i }));
    expect(mockUpdateTopic).toHaveBeenCalledWith({
      title: 'Kubernetes fundamentals',
      ready: true,
    });
  });

  it('waits for the simulations before saying what to do now', async () => {
    vi.mocked(useApplicationSimulations).mockReturnValue({
      data: undefined,
      isLoading: true,
    } as unknown as ReturnType<typeof useApplicationSimulations>);
    renderWithProviders(<RouterProvider router={router} />);
    expect(
      await screen.findByTestId('roadmap-path-loading'),
    ).toBeInTheDocument();
    expect(screen.queryByTestId('roadmap-path')).not.toBeInTheDocument();
  });

  it('counts the simulations already done', async () => {
    vi.mocked(useApplicationSimulations).mockReturnValue({
      data: [
        { analysis: { answers: [] }, durationSeconds: 30 },
        { analysis: null, durationSeconds: 600 },
        // Opened, then closed: not a rehearsal.
        { analysis: null, durationSeconds: 5 },
        { analysis: null, durationSeconds: null },
      ],
    } as unknown as ReturnType<typeof useApplicationSimulations>);
    renderWithProviders(<RouterProvider router={router} />);
    expect(await screen.findByText(/2 simulations done/)).toBeInTheDocument();
  });

  it('completes a path written before the how-to', async () => {
    vi.mocked(useRoadmap).mockReturnValue({
      data: {
        ...roadmap,
        topics: [{ ...roadmap.topics[0], actions: [], question: '' }],
      },
      isLoading: false,
      isError: false,
    } as unknown as ReturnType<typeof useRoadmap>);
    renderWithProviders(<RouterProvider router={router} />);
    fireEvent.click(
      await screen.findByRole('button', { name: /complete the path/i }),
    );
    expect(mockRegenerate).toHaveBeenCalled();
  });

  it('shows the Sources button when the application is loaded', async () => {
    renderWithProviders(<RouterProvider router={router} />);
    expect(
      await screen.findByRole('button', { name: /^sources$/i }),
    ).toBeInTheDocument();
  });

  it('opens the sources modal on click', async () => {
    renderWithProviders(<RouterProvider router={router} />);
    fireEvent.click(await screen.findByRole('button', { name: /^sources$/i }));
    const dialog = await screen.findByRole('dialog');
    // The page <h1> ALSO renders "SRE at Datadog"; scope to the dialog so the
    // query is unambiguous.
    expect(within(dialog).getByText('SRE at Datadog')).toBeInTheDocument();
  });

  it('hides the Sources button when the application is not in cache', async () => {
    vi.mocked(useApplications).mockReturnValue({
      data: undefined,
    } as unknown as ReturnType<typeof useApplications>);
    renderWithProviders(<RouterProvider router={router} />);
    // Wait for the roadmap heading to settle, then assert the button is absent.
    await screen.findByRole('heading', {
      name: /SRE at Datadog|preparation path/i,
    });
    expect(
      screen.queryByRole('button', { name: /^sources$/i }),
    ).not.toBeInTheDocument();
  });
});
