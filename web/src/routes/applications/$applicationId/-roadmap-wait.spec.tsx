import {
  fetchApplications,
  fetchRoadmap,
  fetchSimulations,
} from '@/services/applications/http';
import {
  QueryClient,
  QueryClientProvider,
  focusManager,
} from '@tanstack/react-query';
import {
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRouter,
} from '@tanstack/react-router';
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { RoadmapPage } from './roadmap';

// The real hooks and the real TanStack Query, only the requests are faked:
// what the page says depends on how a failed query starts again.
vi.mock('@/utils/auth.guards', () => ({
  createAuthGuard: vi.fn(() => () => Promise.resolve()),
}));

vi.mock('@/services/applications/http', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  fetchApplications: vi.fn(),
  fetchRoadmap: vi.fn(),
  fetchSimulations: vi.fn(),
}));

const application = {
  applicationId: 'app-1',
  companyName: 'Datadog',
  jobTitle: 'SRE',
  customName: null,
  status: 'sent',
  offerUrl: null,
  offerDetails: null,
  cvDetails: null,
  appliedAt: '2026-07-01T00:00:00.000Z',
  interviewAt: null,
  matchScore: null,
  matchScoreStatus: 'pending',
};

const roadmap = {
  match_score: 62,
  summary: 'Close the Kubernetes gap.',
  topics: [
    {
      title: 'Kubernetes fundamentals',
      priority: 'HIGH',
      rationale: 'Required by the offer.',
      gap: true,
      actions: ['Deploy one service.'],
      question: 'What happens when a pod dies?',
      ready: false,
    },
  ],
  strengths: [],
  talking_points: [],
};

const serverError = Object.assign(new Error(), {
  isAxiosError: true,
  response: { status: 502 },
});
const networkError = Object.assign(new Error(), {
  isAxiosError: true,
  code: 'ERR_NETWORK',
});

/** Each read of the path waits here until the test answers it. */
let reads: { resolve: (value: unknown) => void; reject: (e: Error) => void }[];
const answer = (index: number, settle: (read: (typeof reads)[0]) => void) =>
  act(async () => settle(reads[index]));

/** The writing fails, and the list says it too from then on. */
const failWriting = async (index: number) => {
  vi.mocked(fetchApplications).mockResolvedValue([
    {
      ...application,
      cvDetails: {},
      matchScoreStatus: 'failed',
      roadmapStartedAt: null,
    },
  ] as never);
  await answer(index, (read) => read.reject(serverError));
};

const says = async (text: string) =>
  expect(
    await within(await screen.findByTestId('roadmap-score-card')).findByText(
      text,
    ),
  ).not.toHaveAttribute('aria-hidden');

const renderPage = async (queryClient = new QueryClient()) => {
  const router = createRouter({
    routeTree: createRootRoute({
      component: () => <RoadmapPage applicationId="app-1" />,
    }),
    history: createMemoryHistory(),
  });
  const { unmount } = render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  await screen.findByRole('status');
  return unmount;
};

describe('the wait for the path', () => {
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    reads = [];
    vi.mocked(fetchApplications).mockResolvedValue([
      { ...application, roadmapStartedAt: new Date().toISOString() },
    ] as never);
    vi.mocked(fetchSimulations).mockResolvedValue([]);
    vi.mocked(fetchRoadmap).mockImplementation(
      () =>
        new Promise((resolve, reject) => {
          reads.push({ resolve: resolve as never, reject });
        }),
    );
  });
  afterEach(() => {
    focusManager.setFocused(undefined);
    vi.useRealTimers();
  });

  it('starts again at the full estimate on Retry, then shows the path', async () => {
    await renderPage();
    await says('About 40 seconds');
    await act(() => vi.advanceTimersByTimeAsync(31_000));
    await says('About 10 seconds');

    await failWriting(0);
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'The path could not be written. Your application is saved.',
    );
    await act(() => vi.advanceTimersByTimeAsync(60_000));
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    await says('About 40 seconds');

    await answer(1, (read) => read.resolve(roadmap));
    expect(
      await screen.findByText('Kubernetes fundamentals'),
    ).toBeInTheDocument();
  });

  it('starts again too when coming back to the tab tries again', async () => {
    await renderPage();
    await act(() => vi.advanceTimersByTimeAsync(31_000));
    await failWriting(0);
    await screen.findByRole('alert');
    await act(() => vi.advanceTimersByTimeAsync(60_000));

    await act(async () => {
      focusManager.setFocused(false);
      focusManager.setFocused(true);
    });
    await says('About 40 seconds');
  });

  it('starts again when the page is left on the failure and opened again', async () => {
    const queryClient = new QueryClient();
    const leave = await renderPage(queryClient);
    await act(() => vi.advanceTimersByTimeAsync(31_000));
    // The list is not read again: the cache is all the new page knows.
    vi.mocked(fetchApplications).mockReturnValue(new Promise(() => {}));
    await answer(0, (read) => read.reject(serverError));
    await screen.findByRole('alert');
    leave();
    await act(() => vi.advanceTimersByTimeAsync(60_000));

    await renderPage(queryClient);
    await says('About 40 seconds');
  });

  it('starts again when the page was left before the failure', async () => {
    const queryClient = new QueryClient();
    const leave = await renderPage(queryClient);
    leave();
    vi.mocked(fetchApplications).mockReturnValue(new Promise(() => {}));
    await answer(0, (read) => read.reject(serverError));
    await act(() => vi.advanceTimersByTimeAsync(60_000));

    await renderPage(queryClient);
    await says('About 40 seconds');
  });

  it('starts again when a list read before the failure answers after it', async () => {
    const before = [
      { ...application, roadmapStartedAt: new Date().toISOString() },
    ];
    await renderPage();
    await says('About 40 seconds');
    let answerList: (list: unknown) => void = () => {};
    vi.mocked(fetchApplications).mockReturnValue(
      new Promise((resolve) => {
        answerList = resolve as never;
      }),
    );
    await act(() => vi.advanceTimersByTimeAsync(31_000));
    // The list is now on its way. Reading it again gives nothing yet.
    vi.mocked(fetchApplications).mockReturnValue(new Promise(() => {}));
    await answer(0, (read) => read.reject(serverError));
    await act(async () => answerList(before));
    await screen.findByRole('alert');

    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    await says('About 40 seconds');
  });

  it('keeps counting after a network drop: the server is still writing', async () => {
    await renderPage();
    await act(() => vi.advanceTimersByTimeAsync(21_000));
    await answer(0, (read) => read.reject(networkError));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Could not load your preparation path.',
    );
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    await says('About 20 seconds');
  });

  it('reads the list again after a failure, even while something else is sent', async () => {
    const queryClient = new QueryClient();
    // Never answered, and it does not read the list again by itself.
    void queryClient
      .getMutationCache()
      .build(queryClient, { mutationFn: () => new Promise(() => {}) })
      .execute(undefined);
    await renderPage(queryClient);
    const before = vi.mocked(fetchApplications).mock.calls.length;

    await failWriting(0);

    await waitFor(() =>
      expect(vi.mocked(fetchApplications).mock.calls.length).toBe(before + 1),
    );
  });

  it('starts again when the writing failed while the network was down', async () => {
    await renderPage();
    await answer(0, (read) => read.reject(networkError));
    await screen.findByRole('alert');
    vi.mocked(fetchApplications).mockResolvedValue([
      {
        ...application,
        cvDetails: {},
        matchScoreStatus: 'failed',
        roadmapStartedAt: null,
      },
    ] as never);
    await act(() => vi.advanceTimersByTimeAsync(60_000));
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    await says('About 40 seconds');
  });

  it('moves a lost focus to the wait, then to the title of the finished path', async () => {
    await renderPage();
    await waitFor(() => expect(screen.getByRole('status')).toHaveFocus());
    await answer(0, (read) => read.resolve(roadmap));
    await screen.findByText('Kubernetes fundamentals');
    expect(
      screen.getByRole('heading', { level: 1, name: 'SRE at Datadog' }),
    ).toHaveFocus();
  });

  it('takes no focus for a path that only loads', async () => {
    vi.mocked(fetchApplications).mockResolvedValue([
      {
        ...application,
        matchScoreStatus: 'ready',
        roadmapStartedAt: null,
      },
    ] as never);
    await renderPage();
    await answer(0, (read) => read.resolve(roadmap));
    await screen.findByText('Kubernetes fundamentals');
    expect(document.body).toHaveFocus();
  });
});
