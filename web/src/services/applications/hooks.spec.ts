import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react';
import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  APPLICATIONS_QUERY_KEY,
  PENDING_SCORE_POLL_MS,
  pollWhilePending,
  useCreateApplication,
  useRenameApplication,
  useUpdateApplicationInterviewAt,
  useUpdateApplicationStatus,
} from './hooks';
import {
  createApplication,
  fetchApplications,
  updateApplicationInterviewAt,
  updateApplicationName,
  updateApplicationStatus,
} from './http';
import type { Application } from './types';

vi.mock('./http', () => ({
  createApplication: vi.fn(),
  updateApplicationStatus: vi.fn(),
  updateApplicationName: vi.fn(),
  updateApplicationInterviewAt: vi.fn(),
  // onSettled invalidates the list; make that refetch deterministic so it
  // never clobbers the cache we assert on with a real network call.
  fetchApplications: vi.fn(),
}));

const application: Application = {
  applicationId: 'a1',
  companyName: 'Datadog Paris',
  jobTitle: 'SRE Junior',
  customName: null,
  status: 'sent',
  offerUrl: 'https://example.com/job',
  offerDetails: null,
  cvDetails: null,
  appliedAt: '2026-07-01T00:00:00.000Z',
  interviewAt: null,
  updatedAt: '2026-07-08T00:00:00.000Z',
  matchScore: null,
  matchScoreStatus: 'failed',
};

const renderWithClient = () => {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  });
  // Seed the cache as if useApplications had already fetched.
  queryClient.setQueryData<Application[]>(APPLICATIONS_QUERY_KEY, [
    application,
  ]);

  const wrapper = ({ children }: { children: React.ReactNode }) =>
    React.createElement(QueryClientProvider, { client: queryClient }, children);

  const utils = renderHook(() => useUpdateApplicationStatus(), { wrapper });
  return { queryClient, ...utils };
};

const cachedStatus = (queryClient: QueryClient, applicationId: string) =>
  queryClient
    .getQueryData<Application[]>(APPLICATIONS_QUERY_KEY)
    ?.find((app) => app.applicationId === applicationId)?.status;

describe('pollWhilePending', () => {
  it('re-reads the list every 4 s while a score is pending, and stops after', () => {
    const pending = { ...application, matchScoreStatus: 'pending' as const };
    const ready = {
      ...application,
      matchScore: 70,
      matchScoreStatus: 'ready' as const,
    };
    expect(pollWhilePending([ready, pending])).toBe(PENDING_SCORE_POLL_MS);
    expect(PENDING_SCORE_POLL_MS).toBe(4000);
    expect(pollWhilePending([ready])).toBe(false);
    expect(pollWhilePending(undefined)).toBe(false);
    // Paused while a change is being sent.
    expect(pollWhilePending([pending], true)).toBe(false);
  });
});

describe('useUpdateApplicationStatus', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // Default: the settled-refetch mirrors the server's pre-mutation truth
    // (status "sent"), so it never masks the optimistic/rollback behavior.
    vi.mocked(fetchApplications).mockResolvedValue([application]);
  });

  it('optimistically moves the card to the new status before the request resolves', async () => {
    const moved: Application = { ...application, status: 'interview' };
    // Keep the settled-refetch coherent with the successful move.
    vi.mocked(fetchApplications).mockResolvedValue([moved]);
    let resolveRequest: (value: Application) => void = () => {};
    vi.mocked(updateApplicationStatus).mockReturnValue(
      new Promise<Application>((resolve) => {
        resolveRequest = resolve;
      }),
    );

    const { queryClient, result } = renderWithClient();

    result.current.mutate({ applicationId: 'a1', status: 'interview' });

    // While the request is still pending, the cache already reflects the move.
    await waitFor(() => {
      expect(cachedStatus(queryClient, 'a1')).toBe('interview');
    });

    resolveRequest(moved);
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
  });

  it('rolls the card back to its previous status when the request fails', async () => {
    vi.mocked(updateApplicationStatus).mockRejectedValue(
      new Error('network down'),
    );

    const { queryClient, result } = renderWithClient();

    result.current.mutate({ applicationId: 'a1', status: 'interview' });

    // Assert the rollback the moment the mutation errors — before onSettled's
    // invalidation refetch can reconverge — so a broken onError can't be masked
    // by the settled refetch (which legitimately also returns "sent" here,
    // since the server never applied the change).
    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(cachedStatus(queryClient, 'a1')).toBe('sent');
  });
});

describe('two changes in a row', () => {
  it('keeps a newer date on screen when the one before it is refused', async () => {
    const queryClient = new QueryClient();
    queryClient.setQueryData<Application[]>(APPLICATIONS_QUERY_KEY, [
      application,
    ]);
    let refuse: (error: Error) => void = () => {};
    vi.mocked(updateApplicationInterviewAt)
      .mockReturnValueOnce(new Promise((_, reject) => (refuse = reject)))
      .mockReturnValueOnce(new Promise(() => {}));
    const onRefused = vi.fn();
    const { result } = renderHook(
      () => useUpdateApplicationInterviewAt(onRefused),
      {
        wrapper: ({ children }: { children: React.ReactNode }) =>
          React.createElement(
            QueryClientProvider,
            { client: queryClient },
            children,
          ),
      },
    );
    const date = () =>
      queryClient.getQueryData<Application[]>(APPLICATIONS_QUERY_KEY)![0]
        .interviewAt;
    const [first, second] = ['2027-01-12', '2027-01-20'];
    result.current.mutate({ applicationId: 'a1', interviewAt: first });
    await waitFor(() => expect(date()).toBe(first));
    result.current.mutate({ applicationId: 'a1', interviewAt: second });
    await waitFor(() => expect(date()).toBe(second));
    refuse(new Error('no'));
    await waitFor(() => expect(onRefused).toHaveBeenCalledOnce());
    expect(date()).toBe(second);
  });

  it('undoes only the refused one, and reports each refusal', async () => {
    const other = { ...application, applicationId: 'a2' };
    const { queryClient } = renderWithClient();
    queryClient.setQueryData<Application[]>(APPLICATIONS_QUERY_KEY, [
      application,
      other,
    ]);
    vi.spyOn(queryClient, 'invalidateQueries').mockResolvedValue();
    let refuse: (error: Error) => void = () => {};
    vi.mocked(updateApplicationStatus)
      .mockReturnValueOnce(new Promise((_, reject) => (refuse = reject)))
      .mockResolvedValue(other);
    vi.mocked(updateApplicationInterviewAt).mockRejectedValue(new Error('no'));
    const onRefused = vi.fn();
    const { result } = renderHook(
      () => ({
        status: useUpdateApplicationStatus(onRefused),
        date: useUpdateApplicationInterviewAt(onRefused),
      }),
      {
        wrapper: ({ children }: { children: React.ReactNode }) =>
          React.createElement(
            QueryClientProvider,
            { client: queryClient },
            children,
          ),
      },
    );
    const list = () =>
      queryClient
        .getQueryData<Application[]>(APPLICATIONS_QUERY_KEY)!
        .map((app) => [app.status, app.interviewAt]);
    result.current.status.mutate({ applicationId: 'a1', status: 'interview' });
    result.current.date.mutate({
      applicationId: 'a1',
      interviewAt: '2027-01-12T11:00:00.000Z',
    });
    result.current.status.mutate({ applicationId: 'a2', status: 'accepted' });
    await waitFor(() =>
      expect(list()).toEqual([
        ['interview', '2027-01-12T11:00:00.000Z'],
        ['accepted', null],
      ]),
    );
    refuse(new Error('no'));
    // The date is refused in turn, and does not bring the refused move back.
    await waitFor(() => expect(onRefused).toHaveBeenCalledTimes(2));
    expect(list()).toEqual([
      ['sent', null],
      ['accepted', null],
    ]);
  });

  it('re-reads the list only after the last one, so a new date does not vanish', async () => {
    const queryClient = new QueryClient({
      defaultOptions: { mutations: { retry: false } },
    });
    queryClient.setQueryData<Application[]>(APPLICATIONS_QUERY_KEY, [
      application,
    ]);
    const reread = vi.spyOn(queryClient, 'invalidateQueries');
    let answerMove: (app: Application) => void = () => {};
    let answerDate: (app: Application) => void = () => {};
    vi.mocked(updateApplicationStatus).mockReturnValue(
      new Promise((resolve) => (answerMove = resolve)),
    );
    vi.mocked(updateApplicationInterviewAt).mockReturnValue(
      new Promise((resolve) => (answerDate = resolve)),
    );
    const { result } = renderHook(
      () => ({
        status: useUpdateApplicationStatus(),
        date: useUpdateApplicationInterviewAt(),
      }),
      {
        wrapper: ({ children }: { children: React.ReactNode }) =>
          React.createElement(
            QueryClientProvider,
            { client: queryClient },
            children,
          ),
      },
    );
    result.current.status.mutate({ applicationId: 'a1', status: 'interview' });
    result.current.date.mutate({
      applicationId: 'a1',
      interviewAt: '2027-01-12T11:00:00.000Z',
    });
    await waitFor(() => expect(updateApplicationStatus).toHaveBeenCalled());
    answerMove(application);
    await waitFor(() =>
      expect(updateApplicationInterviewAt).toHaveBeenCalled(),
    );
    expect(reread).not.toHaveBeenCalled();
    answerDate(application);
    await waitFor(() => expect(reread).toHaveBeenCalledOnce());
  });
});

describe('useRenameApplication', () => {
  const renderRename = () => {
    const queryClient = new QueryClient({
      defaultOptions: { mutations: { retry: false } },
    });
    queryClient.setQueryData<Application[]>(APPLICATIONS_QUERY_KEY, [
      application,
    ]);
    const wrapper = ({ children }: { children: React.ReactNode }) =>
      React.createElement(
        QueryClientProvider,
        { client: queryClient },
        children,
      );
    return {
      queryClient,
      ...renderHook(() => useRenameApplication(), { wrapper }),
    };
  };
  const cachedName = (queryClient: QueryClient) =>
    queryClient.getQueryData<Application[]>(APPLICATIONS_QUERY_KEY)?.[0]
      ?.customName;

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(fetchApplications).mockReturnValue(new Promise(() => {}));
  });

  it('shows the trimmed name at once and sends it', async () => {
    vi.mocked(updateApplicationName).mockReturnValue(new Promise(() => {}));
    const { queryClient, result } = renderRename();

    result.current.mutate({ applicationId: 'a1', customName: '  SRE Paris ' });

    await waitFor(() => expect(cachedName(queryClient)).toBe('SRE Paris'));
    expect(updateApplicationName).toHaveBeenCalledWith('a1', 'SRE Paris');
  });

  it('sends null for a blank name', async () => {
    vi.mocked(updateApplicationName).mockResolvedValue(application);
    const { result } = renderRename();

    result.current.mutate({ applicationId: 'a1', customName: '   ' });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(updateApplicationName).toHaveBeenCalledWith('a1', null);
  });

  it('puts the old name back when the request fails', async () => {
    vi.mocked(updateApplicationName).mockRejectedValue(new Error('down'));
    const { queryClient, result } = renderRename();

    result.current.mutate({ applicationId: 'a1', customName: 'SRE Paris' });

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(cachedName(queryClient)).toBeNull();
  });
});

describe('useCreateApplication', () => {
  const create = async (created: Application) => {
    vi.mocked(createApplication).mockResolvedValue(created);
    const queryClient = new QueryClient();
    queryClient.setQueryData<Application[]>(APPLICATIONS_QUERY_KEY, [
      application,
    ]);
    queryClient.setQueryData(['roadmap', 'a1'], { summary: 'old path' });
    const { result } = renderHook(() => useCreateApplication(), {
      wrapper: ({ children }: { children: React.ReactNode }) =>
        React.createElement(
          QueryClientProvider,
          { client: queryClient },
          children,
        ),
    });

    await result.current.mutateAsync({ url: 'https://example.com/job' });
    return {
      ids: queryClient
        .getQueryData<Application[]>(APPLICATIONS_QUERY_KEY)
        ?.map((app) => app.applicationId),
      oldPath: queryClient.getQueryData(['roadmap', 'a1']),
    };
  };

  it('puts the new application in the list before it is read again', async () => {
    const { ids, oldPath } = await create({
      ...application,
      applicationId: 'a2',
    });
    expect(ids).toEqual(['a2', 'a1']);
    expect(oldPath).toBeDefined();
  });

  it('keeps one row and drops the old path when the offer was known', async () => {
    const { ids, oldPath } = await create({
      ...application,
      matchScoreStatus: 'pending',
    });
    expect(ids).toEqual(['a1']);
    expect(oldPath).toBeUndefined();
  });
});
