import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import axiosInstance from '../axiosInstance';
import {
  useRegenerateRoadmap,
  useRoadmap,
  useUpdateTalkingPoint,
} from './hooks';
import { fetchRoadmap, regenerateRoadmap, updateTalkingPoint } from './http';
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
    },
  ],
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
});
