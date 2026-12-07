import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import {
  createApplication,
  deleteApplication,
  fetchApplications,
  fetchRoadmap,
  regenerateRoadmap,
  updateApplicationInterviewAt,
  updateApplicationStatus,
} from './http';
import type {
  Application,
  ApplicationStatus,
  CreateApplicationInput,
} from './types';

export const APPLICATIONS_QUERY_KEY = ['applications'] as const;

/** How often the list is re-read while a match score is being generated. */
export const PENDING_SCORE_POLL_MS = 4000;

/** Re-read the list while a score is pending (the server generates it in the
 * background), and stop as soon as none is. */
export const pollWhilePending = (data: Application[] | undefined) =>
  data?.some((app) => app.matchScoreStatus === 'pending')
    ? PENDING_SCORE_POLL_MS
    : false;

export const useApplications = (options?: { enabled?: boolean }) =>
  useQuery({
    queryKey: APPLICATIONS_QUERY_KEY,
    queryFn: fetchApplications,
    enabled: options?.enabled,
    refetchInterval: (query) => pollWhilePending(query.state.data),
  });

export const useCreateApplication = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateApplicationInput) => createApplication(input),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: APPLICATIONS_QUERY_KEY });
    },
  });
};

/**
 * Optimistic status change: the kanban card moves immediately, rolls back on
 * error, and always reconverges with the server (onSettled invalidation).
 */
export const useUpdateApplicationStatus = () => {
  const queryClient = useQueryClient();
  return useMutation({
    // Shared scope serializes status/delete mutations so concurrent card ops
    // run one at a time — prevents in-flight cards from racing each other and
    // keeps pendingIds (derived from mutation.variables) correct per card.
    scope: { id: 'applications' },
    mutationFn: ({
      applicationId,
      status,
    }: {
      applicationId: string;
      status: ApplicationStatus;
    }) => updateApplicationStatus(applicationId, status),
    onMutate: async ({ applicationId, status }) => {
      await queryClient.cancelQueries({ queryKey: APPLICATIONS_QUERY_KEY });
      const previous = queryClient.getQueryData<Application[]>(
        APPLICATIONS_QUERY_KEY,
      );
      queryClient.setQueryData<Application[]>(APPLICATIONS_QUERY_KEY, (old) =>
        old?.map((app) =>
          app.applicationId === applicationId ? { ...app, status } : app,
        ),
      );
      return { previous };
    },
    onError: (_error, _variables, context) => {
      if (context?.previous) {
        queryClient.setQueryData(APPLICATIONS_QUERY_KEY, context.previous);
      }
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: APPLICATIONS_QUERY_KEY });
    },
  });
};

/**
 * Optimistic interview-date change: the card updates immediately, rolls back on
 * error, and reconverges with the server (onSettled invalidation).
 */
export const useUpdateApplicationInterviewAt = () => {
  const queryClient = useQueryClient();
  return useMutation({
    scope: { id: 'applications' },
    mutationFn: ({
      applicationId,
      interviewAt,
    }: {
      applicationId: string;
      interviewAt: string | null;
    }) => updateApplicationInterviewAt(applicationId, interviewAt),
    onMutate: async ({ applicationId, interviewAt }) => {
      await queryClient.cancelQueries({ queryKey: APPLICATIONS_QUERY_KEY });
      const previous = queryClient.getQueryData<Application[]>(
        APPLICATIONS_QUERY_KEY,
      );
      queryClient.setQueryData<Application[]>(APPLICATIONS_QUERY_KEY, (old) =>
        old?.map((app) =>
          app.applicationId === applicationId ? { ...app, interviewAt } : app,
        ),
      );
      return { previous };
    },
    onError: (_error, _variables, context) => {
      if (context?.previous) {
        queryClient.setQueryData(APPLICATIONS_QUERY_KEY, context.previous);
      }
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: APPLICATIONS_QUERY_KEY });
    },
  });
};

export const useDeleteApplication = () => {
  const queryClient = useQueryClient();
  return useMutation({
    // Same scope as status updates — serialized against them so a delete and a
    // status change on different cards don't run concurrently.
    scope: { id: 'applications' },
    mutationFn: (applicationId: string) => deleteApplication(applicationId),
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: APPLICATIONS_QUERY_KEY });
    },
  });
};

/**
 * Server lazily generates on first call; afterwards this returns the cache.
 * `retry: false` because a cache-miss GET triggers a Groq generation server
 * side — the default 3 retries would fan a transient failure into 3 extra
 * LLM calls. The error state offers a manual Retry (regenerate) instead.
 */
export const useRoadmap = (applicationId: string) =>
  useQuery({
    queryKey: ['roadmap', applicationId],
    queryFn: () => fetchRoadmap(applicationId),
    retry: false,
  });

export const useRegenerateRoadmap = (applicationId: string) => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => regenerateRoadmap(applicationId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['roadmap', applicationId] });
    },
  });
};
