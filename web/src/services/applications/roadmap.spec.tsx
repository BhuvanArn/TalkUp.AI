import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import { AxiosError, type AxiosResponse } from 'axios';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import axiosInstance from '../axiosInstance';
import {
  useApplicationSimulations,
  useRegenerateRoadmap,
  useRoadmap,
  useUpdateRoadmapTopic,
  useUpdateTalkingPoint,
} from './hooks';
import {
  fetchRoadmap,
  regenerateRoadmap,
  updateRoadmapTopic,
  updateTalkingPoint,
} from './http';
import type { Roadmap } from './types';

vi.mock('../axiosInstance', () => ({
  default: { get: vi.fn(), post: vi.fn(), patch: vi.fn() },
}));

const mockedAxios = axiosInstance as unknown as {
  get: ReturnType<typeof vi.fn>;
  post: ReturnType<typeof vi.fn>;
  patch: ReturnType<typeof vi.fn>;
};

const roadmap: Roadmap = {
  match_score: 62,
  summary: 'Close the Kubernetes gap.',
  topics: [
    {
      title: 'Kubernetes fundamentals',
      priority: 'HIGH',
      rationale: 'Required by the offer, absent from the CV.',
      gap: true,
      actions: ['Deploy one service on a local cluster.'],
      question: 'What happens when a pod dies?',
      ready: false,
    },
  ],
  strengths: [],
  talking_points: [],
};

describe('roadmap http', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('GETs the roadmap for an application', async () => {
    mockedAxios.get.mockResolvedValue({ data: roadmap });
    await expect(fetchRoadmap('app-1')).resolves.toEqual(roadmap);
    expect(mockedAxios.get).toHaveBeenCalledWith(
      '/v1/api/applications/app-1/roadmap',
    );
  });

  it('fills what an older server does not send yet', async () => {
    mockedAxios.get.mockResolvedValue({
      data: {
        match_score: 62,
        summary: 'Close the Kubernetes gap.',
        topics: [
          { title: 'Kubernetes', priority: 'HIGH', rationale: 'r', gap: true },
        ],
      },
    });
    await expect(fetchRoadmap('app-1')).resolves.toEqual({
      match_score: 62,
      summary: 'Close the Kubernetes gap.',
      topics: [
        {
          title: 'Kubernetes',
          priority: 'HIGH',
          rationale: 'r',
          gap: true,
          actions: [],
          question: '',
          ready: false,
        },
      ],
      strengths: [],
      talking_points: [],
    });
  });

  it('POSTs a roadmap regeneration', async () => {
    mockedAxios.post.mockResolvedValue({ data: roadmap });
    await expect(regenerateRoadmap('app-1')).resolves.toEqual(roadmap);
    expect(mockedAxios.post).toHaveBeenCalledWith(
      '/v1/api/applications/app-1/roadmap/regenerate',
    );
  });

  it('PATCHes the marks of a talking point', async () => {
    mockedAxios.patch.mockResolvedValue({ data: roadmap });
    const change = { mission: 'Pipeline', hidden: true };
    await expect(updateTalkingPoint('app-1', change)).resolves.toEqual(roadmap);
    expect(mockedAxios.patch).toHaveBeenCalledWith(
      '/v1/api/applications/app-1/roadmap/talking-points',
      change,
    );
  });

  it('PATCHes the mark of a step', async () => {
    mockedAxios.patch.mockResolvedValue({ data: roadmap });
    const change = { title: 'Kubernetes fundamentals', ready: true };
    await expect(updateRoadmapTopic('app-1', change)).resolves.toEqual(roadmap);
    expect(mockedAxios.patch).toHaveBeenCalledWith(
      '/v1/api/applications/app-1/roadmap/topics',
      change,
    );
  });
});

describe('roadmap hooks', () => {
  let queryClient: QueryClient;

  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );

  beforeEach(() => {
    vi.clearAllMocks();
    queryClient = new QueryClient({
      defaultOptions: {
        queries: { retry: false },
        mutations: { retry: false },
      },
    });
  });

  it('useRoadmap fetches and exposes the roadmap', async () => {
    mockedAxios.get.mockResolvedValue({ data: roadmap });

    const { result } = renderHook(() => useRoadmap('app-1'), { wrapper });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toEqual(roadmap);
  });

  it('useRegenerateRoadmap invalidates the roadmap query on success', async () => {
    mockedAxios.post.mockResolvedValue({ data: roadmap });
    queryClient.setQueryData(['roadmap', 'app-1'], {
      match_score: 0,
      summary: 'stale',
      topics: [],
    });

    const { result } = renderHook(() => useRegenerateRoadmap('app-1'), {
      wrapper,
    });
    await act(async () => {
      await result.current.mutateAsync();
    });

    expect(queryClient.getQueryState(['roadmap', 'app-1'])?.isInvalidated).toBe(
      true,
    );
  });

  describe('useUpdateTalkingPoint', () => {
    const withPoints: Roadmap = {
      ...roadmap,
      talking_points: [
        { mission: 'Pipeline', angle: 'a', understood: false, hidden: false },
        { mission: 'On-call', angle: 'b', understood: false, hidden: false },
      ],
    };
    const cached = () =>
      queryClient.getQueryData<Roadmap>(['roadmap', 'app-1'])?.talking_points;

    it('changes the card at once, then keeps what the server saved', async () => {
      queryClient.setQueryData(['roadmap', 'app-1'], withPoints);
      let answer: (value: unknown) => void = () => {};
      mockedAxios.patch.mockReturnValue(
        new Promise((resolve) => {
          answer = resolve;
        }),
      );
      const { result } = renderHook(() => useUpdateTalkingPoint('app-1'), {
        wrapper,
      });

      act(() =>
        result.current.mutate({ mission: 'Pipeline', understood: true }),
      );
      await waitFor(() => expect(cached()?.[0].understood).toBe(true));
      expect(cached()?.[1].understood).toBe(false);

      const saved = {
        ...withPoints,
        talking_points: [
          { ...withPoints.talking_points[0], understood: true },
          withPoints.talking_points[1],
        ],
      };
      await act(async () => answer({ data: saved }));
      await waitFor(() => expect(result.current.isSuccess).toBe(true));
      expect(cached()).toEqual(saved.talking_points);
    });

    it('sends quick changes one after another, the later one kept', async () => {
      queryClient.setQueryData(['roadmap', 'app-1'], withPoints);
      const answers: ((value: unknown) => void)[] = [];
      mockedAxios.patch.mockImplementation(
        () => new Promise((resolve) => answers.push(resolve)),
      );
      const { result } = renderHook(() => useUpdateTalkingPoint('app-1'), {
        wrapper,
      });

      act(() => {
        result.current.mutate({ mission: 'Pipeline', understood: true });
        result.current.mutate({ mission: 'On-call', hidden: true });
      });
      await waitFor(() => expect(cached()?.[1].hidden).toBe(true));
      // The second waits for the first.
      expect(mockedAxios.patch).toHaveBeenCalledTimes(1);

      // The first answer does not know the second change: it must not undo it.
      await act(async () =>
        answers[0]({
          data: {
            ...withPoints,
            talking_points: [
              { ...withPoints.talking_points[0], understood: true },
              withPoints.talking_points[1],
            ],
          },
        }),
      );
      expect(cached()?.[1].hidden).toBe(true);
      await waitFor(() => expect(mockedAxios.patch).toHaveBeenCalledTimes(2));
    });

    it('waits for a queued change instead of reloading, and says it failed', async () => {
      queryClient.setQueryData(['roadmap', 'app-1'], withPoints);
      const calls: {
        resolve: (value: unknown) => void;
        reject: (error: unknown) => void;
      }[] = [];
      mockedAxios.patch.mockImplementation(
        () => new Promise((resolve, reject) => calls.push({ resolve, reject })),
      );
      const invalidate = vi.spyOn(queryClient, 'invalidateQueries');
      const { result } = renderHook(() => useUpdateTalkingPoint('app-1'), {
        wrapper,
      });

      act(() => {
        result.current.mutate({ mission: 'Pipeline', understood: true });
        result.current.mutate({ mission: 'On-call', hidden: true });
      });
      await waitFor(() => expect(calls).toHaveLength(1));
      await act(async () => calls[0].reject(new Error('down')));

      // The second change still shows, and the failure is told.
      expect(invalidate).not.toHaveBeenCalled();
      expect(cached()?.[1].hidden).toBe(true);
      await waitFor(() => expect(result.current.saveFailed).toBe(true));

      await waitFor(() => expect(calls).toHaveLength(2));
      const saved = {
        ...withPoints,
        talking_points: [
          withPoints.talking_points[0],
          { ...withPoints.talking_points[1], hidden: true },
        ],
      };
      await act(async () => calls[1].resolve({ data: saved }));
      await waitFor(() => expect(cached()).toEqual(saved.talking_points));
      // The first change's failure stays told until the next change.
      expect(result.current.saveFailed).toBe(true);
    });

    it('reloads the roadmap when the change fails', async () => {
      queryClient.setQueryData(['roadmap', 'app-1'], withPoints);
      mockedAxios.patch.mockRejectedValue(new Error('down'));
      mockedAxios.get.mockResolvedValue({ data: withPoints });
      const invalidate = vi.spyOn(queryClient, 'invalidateQueries');
      const { result } = renderHook(() => useUpdateTalkingPoint('app-1'), {
        wrapper,
      });

      act(() => result.current.mutate({ mission: 'Pipeline', hidden: true }));
      await waitFor(() => expect(result.current.saveFailed).toBe(true));
      expect(invalidate).toHaveBeenCalledWith({
        queryKey: ['roadmap', 'app-1'],
      });
    });
  });

  it('takes back a mark that was not saved, even when the reload fails too', async () => {
    const full: Roadmap = {
      ...roadmap,
      talking_points: [
        { mission: 'Pipeline', angle: 'a', understood: true, hidden: false },
      ],
    };
    queryClient.setQueryData(['roadmap', 'app-1'], full);
    mockedAxios.patch.mockRejectedValue(new Error('down'));
    mockedAxios.get.mockRejectedValue(new Error('down'));
    const { result } = renderHook(
      () => ({
        point: useUpdateTalkingPoint('app-1'),
        step: useUpdateRoadmapTopic('app-1'),
        page: useRoadmap('app-1'),
      }),
      { wrapper },
    );

    act(() =>
      result.current.step.mutate({
        title: 'Kubernetes fundamentals',
        ready: true,
      }),
    );
    await waitFor(() => expect(result.current.step.saveFailed).toBe(true));
    act(() =>
      result.current.point.mutate({ mission: 'Pipeline', hidden: true }),
    );
    await waitFor(() => expect(result.current.point.saveFailed).toBe(true));
    expect(result.current.page.data).toEqual(full);
  });

  it('answers a verdict at once, and asks again when the save fails', async () => {
    const practice = {
      interview_id: 'i1',
      date: '2026-06-14T10:00:00.000Z',
      verdict: 'to_improve' as const,
      quote: 'q',
      feedback: 'f',
      answered: false,
    };
    const contested = {
      ...roadmap,
      topics: [{ ...roadmap.topics[0], ready: true, practice }],
    };
    queryClient.setQueryData(['roadmap', 'app-1'], contested);
    let fail = (_: Error) => {};
    mockedAxios.patch.mockReturnValueOnce(
      new Promise((_, reject) => {
        fail = reject;
      }),
    );
    const { result } = renderHook(() => useUpdateRoadmapTopic('app-1'), {
      wrapper,
    });
    const cached = () =>
      queryClient.getQueryData<Roadmap>(['roadmap', 'app-1'])?.topics[0];

    act(() =>
      result.current.mutate({ title: contested.topics[0].title, ready: true }),
    );
    await waitFor(() => expect(cached()?.practice?.answered).toBe(true));
    act(() => fail(new Error('down')));
    await waitFor(() => expect(cached()).toEqual(contested.topics[0]));
  });

  it('reads the simulations again until the last one is matched, then the roadmap', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const item = { interviewId: 'i1' };
    mockedAxios.get
      .mockResolvedValueOnce({ data: [{ ...item, pathReviewPending: true }] })
      .mockResolvedValue({ data: [{ ...item, pathReviewPending: false }] });
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries');
    const { result } = renderHook(() => useApplicationSimulations('app-1'), {
      wrapper,
    });
    await waitFor(() =>
      expect(result.current.data?.[0].pathReviewPending).toBe(true),
    );
    expect(invalidate).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(3000);
    await waitFor(() =>
      expect(result.current.data?.[0].pathReviewPending).toBe(false),
    );
    expect(invalidate).toHaveBeenCalledWith({
      queryKey: ['roadmap', 'app-1'],
    });
    const calls = mockedAxios.get.mock.calls.length;
    await vi.advanceTimersByTimeAsync(10_000);
    expect(mockedAxios.get).toHaveBeenCalledTimes(calls);
    vi.useRealTimers();
  });

  it.each([
    ['stops when the application is gone', 404, 0],
    ['asks again, less often, when the server is down', 502, 1],
  ])('%s', async (_name, status, more) => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    mockedAxios.get
      .mockResolvedValueOnce({
        data: [{ interviewId: 'i1', pathReviewPending: true }],
      })
      .mockRejectedValue(
        new AxiosError('down', undefined, undefined, undefined, {
          status,
        } as AxiosResponse),
      );
    const { result, unmount } = renderHook(
      () => useApplicationSimulations('app-1'),
      { wrapper },
    );
    await waitFor(() => expect(result.current.data).toHaveLength(1));
    await vi.advanceTimersByTimeAsync(3000);
    await waitFor(() =>
      expect(
        queryClient.getQueryState(['application-simulations', 'app-1'])?.status,
      ).toBe('error'),
    );
    // What was read stays.
    expect(result.current.data).toHaveLength(1);

    const calls = mockedAxios.get.mock.calls.length;
    await vi.advanceTimersByTimeAsync(10_000);
    expect(mockedAxios.get).toHaveBeenCalledTimes(calls);
    await vi.advanceTimersByTimeAsync(6000);
    expect(mockedAxios.get).toHaveBeenCalledTimes(calls + more);

    unmount();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(mockedAxios.get).toHaveBeenCalledTimes(calls + more);
    mockedAxios.get.mockReset();
    vi.useRealTimers();
  });

  it('forgets a roadmap no page shows once the simulation is matched', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    queryClient.setQueryData(['roadmap', 'app-1'], roadmap);
    mockedAxios.get
      .mockResolvedValueOnce({
        data: [{ interviewId: 'i1', pathReviewPending: true }],
      })
      .mockResolvedValue({ data: [] });
    const { result } = renderHook(
      () => ({
        list: useApplicationSimulations('app-1'),
        // The analytics page, which has nothing to show from it yet.
        page: useRoadmap('app-1', { enabled: false }),
      }),
      { wrapper },
    );
    await waitFor(() => expect(result.current.list.data).toHaveLength(1));
    await vi.advanceTimersByTimeAsync(3000);
    await waitFor(() => expect(result.current.list.data).toEqual([]));
    // The path opens on a loading state, not on what it said before.
    expect(queryClient.getQueryData(['roadmap', 'app-1'])).toBeUndefined();
    mockedAxios.get.mockReset();
    vi.useRealTimers();
  });

  it('does not say a simulation is matched before the roadmap shows it', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    let pathReviewPending = true;
    let loads = 0;
    let land = (_: { data: Roadmap }) => {};
    mockedAxios.get.mockImplementation((url: string) => {
      if (!url.includes('roadmap')) {
        return Promise.resolve({
          data: [{ interviewId: 'i1', pathReviewPending }],
        });
      }
      loads += 1;
      return loads === 1
        ? Promise.resolve({ data: roadmap })
        : new Promise((resolve) => {
            land = resolve;
          });
    });
    const { result } = renderHook(
      () => ({
        list: useApplicationSimulations('app-1'),
        page: useRoadmap('app-1'),
      }),
      { wrapper },
    );
    const pending = () => result.current.list.data?.[0].pathReviewPending;
    await waitFor(() => expect(pending()).toBe(true));

    pathReviewPending = false;
    await vi.advanceTimersByTimeAsync(3000);
    await waitFor(() => expect(loads).toBe(2));
    expect(pending()).toBe(true);

    act(() => land({ data: { ...roadmap, summary: 'with verdicts' } }));
    await waitFor(() => expect(pending()).toBe(false));
    expect(result.current.page.data?.summary).toBe('with verdicts');
    mockedAxios.get.mockReset();
    vi.useRealTimers();
  });

  it('reads the roadmap again when its reload after the verdicts was refused', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    let pathReviewPending = true;
    let refused = false;
    mockedAxios.get.mockImplementation((url: string) => {
      if (!url.includes('roadmap')) {
        return Promise.resolve({
          data: [{ interviewId: 'i1', pathReviewPending }],
        });
      }
      if (pathReviewPending) return Promise.resolve({ data: roadmap });
      if (!refused) {
        refused = true;
        return Promise.reject(
          new AxiosError('later', undefined, undefined, undefined, {
            status: 429,
          } as AxiosResponse),
        );
      }
      return Promise.resolve({ data: { ...roadmap, summary: 'verdicts' } });
    });
    const { result } = renderHook(
      () => ({
        list: useApplicationSimulations('app-1'),
        page: useRoadmap('app-1'),
      }),
      { wrapper },
    );
    const pending = () => result.current.list.data?.[0].pathReviewPending;
    await waitFor(() => expect(pending()).toBe(true));
    await waitFor(() => expect(result.current.page.data).toBeDefined());

    pathReviewPending = false;
    await vi.advanceTimersByTimeAsync(3000);
    await waitFor(() => expect(refused).toBe(true));
    // Still being read, as far as the page can tell, and the roadmap stays.
    expect(pending()).toBe(true);
    expect(result.current.page.data?.summary).toBe(roadmap.summary);

    await vi.advanceTimersByTimeAsync(15_000);
    await waitFor(() => expect(pending()).toBe(false));
    expect(result.current.page.data?.summary).toBe('verdicts');
    mockedAxios.get.mockReset();
    vi.useRealTimers();
  });

  it('does not read the roadmap again once generating it has failed', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    let pathReviewPending = true;
    let failures = 0;
    mockedAxios.get.mockImplementation((url: string) => {
      if (!url.includes('roadmap')) {
        return Promise.resolve({
          data: [{ interviewId: 'i1', pathReviewPending }],
        });
      }
      if (pathReviewPending) return Promise.resolve({ data: roadmap });
      failures += 1;
      return Promise.reject(
        new AxiosError('no', undefined, undefined, undefined, {
          status: 500,
        } as AxiosResponse),
      );
    });
    const { result } = renderHook(
      () => ({
        list: useApplicationSimulations('app-1'),
        page: useRoadmap('app-1'),
      }),
      { wrapper },
    );
    const pending = () => result.current.list.data?.[0].pathReviewPending;
    await waitFor(() => expect(pending()).toBe(true));
    await waitFor(() => expect(result.current.page.data).toBeDefined());

    pathReviewPending = false;
    await vi.advanceTimersByTimeAsync(3000);
    await waitFor(() => expect(pending()).toBe(false));
    await vi.advanceTimersByTimeAsync(60_000);
    expect(failures).toBe(1);
    mockedAxios.get.mockReset();
    vi.useRealTimers();
  });

  it('says which mark failed when another one is queued behind it', async () => {
    const [first] = roadmap.topics;
    const two = { ...roadmap, topics: [first, { ...first, title: 'Kafka' }] };
    queryClient.setQueryData(['roadmap', 'app-1'], two);
    const saved = {
      ...two,
      topics: [first, { ...two.topics[1], ready: true }],
    };
    mockedAxios.patch
      .mockRejectedValueOnce(new Error('down'))
      .mockResolvedValueOnce({ data: saved });
    const { result } = renderHook(() => useUpdateRoadmapTopic('app-1'), {
      wrapper,
    });

    act(() => {
      result.current.mutate({ title: first.title, ready: true });
      result.current.mutate({ title: 'Kafka', ready: true });
    });
    await waitFor(() =>
      expect(queryClient.getQueryData(['roadmap', 'app-1'])).toEqual(saved),
    );
    expect(result.current.failed).toEqual([
      { title: first.title, ready: true },
    ]);
  });

  it('forgets a failed mark once a later one of the same step is saved', async () => {
    queryClient.setQueryData(['roadmap', 'app-1'], roadmap);
    mockedAxios.patch
      .mockRejectedValueOnce(new Error('down'))
      .mockResolvedValueOnce({ data: roadmap });
    const { result } = renderHook(() => useUpdateRoadmapTopic('app-1'), {
      wrapper,
    });

    act(() => {
      result.current.mutate({ title: roadmap.topics[0].title, ready: true });
      result.current.mutate({ title: roadmap.topics[0].title, ready: false });
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.failed).toEqual([]);
  });

  it('marks a step at once, and queues it behind a talking point', async () => {
    const full: Roadmap = {
      ...roadmap,
      talking_points: [
        { mission: 'Pipeline', angle: 'a', understood: false, hidden: false },
      ],
    };
    queryClient.setQueryData(['roadmap', 'app-1'], full);
    const answers: ((value: unknown) => void)[] = [];
    mockedAxios.patch.mockImplementation(
      () => new Promise((resolve) => answers.push(resolve)),
    );
    const { result } = renderHook(
      () => ({
        point: useUpdateTalkingPoint('app-1'),
        step: useUpdateRoadmapTopic('app-1'),
      }),
      { wrapper },
    );
    const cached = () =>
      queryClient.getQueryData<Roadmap>(['roadmap', 'app-1']);

    act(() => {
      result.current.point.mutate({ mission: 'Pipeline', understood: true });
      result.current.step.mutate({
        title: 'Kubernetes fundamentals',
        ready: true,
      });
    });
    await waitFor(() => expect(cached()?.topics[0].ready).toBe(true));
    // The server rewrites the whole roadmap: one mark at a time.
    expect(mockedAxios.patch).toHaveBeenCalledTimes(1);

    // The point's answer does not know the step yet: it must not undo it.
    const pointSaved = {
      ...full,
      talking_points: [{ ...full.talking_points[0], understood: true }],
    };
    await act(async () => answers[0]({ data: pointSaved }));
    expect(cached()?.topics[0].ready).toBe(true);

    await waitFor(() => expect(mockedAxios.patch).toHaveBeenCalledTimes(2));
    const allSaved = {
      ...pointSaved,
      topics: [{ ...full.topics[0], ready: true }],
    };
    await act(async () => answers[1]({ data: allSaved }));
    await waitFor(() => expect(cached()).toEqual(allSaved));
  });
});
