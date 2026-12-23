import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { QueryClient } from '@tanstack/react-query';
import { useState } from 'react';

import {
  createApplication,
  deleteApplication,
  fetchApplications,
  fetchRoadmap,
  fetchSimulations,
  regenerateRoadmap,
  updateApplicationInterviewAt,
  updateApplicationName,
  updateApplicationStatus,
  updateTalkingPoint,
} from './http';
import type {
  Application,
  ApplicationStatus,
  CreateApplicationInput,
  Roadmap,
  TalkingPointChange,
} from './types';

export const APPLICATIONS_QUERY_KEY = ['applications'] as const;

/** How often the list is re-read while a match score is being generated. */
export const PENDING_SCORE_POLL_MS = 4000;

/** Re-read the list while a score is pending (the server generates it in the
 * background), and stop as soon as none is. Paused while a change is being
 * sent: a poll landing then would put back the old status over the optimistic
 * one. The mutation's own refetch resumes it. */
export const pollWhilePending = (
  data: Application[] | undefined,
  mutating = false,
) =>
  !mutating && data?.some((app) => app.matchScoreStatus === 'pending')
    ? PENDING_SCORE_POLL_MS
    : false;

export const useApplications = (options?: { enabled?: boolean }) => {
  const queryClient = useQueryClient();
  return useQuery({
    queryKey: APPLICATIONS_QUERY_KEY,
    queryFn: fetchApplications,
    enabled: options?.enabled,
    refetchInterval: (query) =>
      pollWhilePending(query.state.data, queryClient.isMutating() > 0),
  });
};

/** Changes to the list run one at a time. */
const APPLICATIONS_SCOPE = { id: 'applications' };

/**
 * Re-reads the list once the last queued change is done. A refetch between two
 * of them would put back what the next one has already changed on screen: a
 * date given right after a move would vanish, then come back.
 */
const refetchAfterLast = (queryClient: QueryClient) => {
  const queued = queryClient.isMutating({
    predicate: ({ options }) => options.scope?.id === APPLICATIONS_SCOPE.id,
  });
  // The one that is settling still counts.
  if (queued > 1) return;
  queryClient.invalidateQueries({ queryKey: APPLICATIONS_QUERY_KEY });
};

/**
 * Undoes one refused change: only its own field of its own application, and
 * only while it still shows what was refused. Another change may be on screen
 * since, on this application or another, and must stay. Two refusals in a row
 * on one field show the first refused value until the re-read that follows.
 */
const putBack = <K extends 'status' | 'interviewAt' | 'customName'>(
  queryClient: QueryClient,
  previous: Application | undefined,
  field: K,
  refused: Application[K],
) => {
  if (!previous) return;
  queryClient.setQueryData<Application[]>(APPLICATIONS_QUERY_KEY, (old) =>
    old?.map((app) =>
      app.applicationId === previous.applicationId && app[field] === refused
        ? { ...app, [field]: previous[field] }
        : app,
    ),
  );
};

/** Told of each refused change, even when another one followed or the page was
 * left, unlike the `onError` given to `mutate`. */
type OnRefused = (applicationId: string) => void;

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
export const useUpdateApplicationStatus = (onRefused?: OnRefused) => {
  const queryClient = useQueryClient();
  return useMutation({
    // Shared scope serializes status/delete mutations so concurrent card ops
    // run one at a time — prevents in-flight cards from racing each other and
    // keeps pendingIds (derived from mutation.variables) correct per card.
    scope: APPLICATIONS_SCOPE,
    mutationFn: ({
      applicationId,
      status,
    }: {
      applicationId: string;
      status: ApplicationStatus;
    }) => updateApplicationStatus(applicationId, status),
    onMutate: async ({ applicationId, status }) => {
      await queryClient.cancelQueries({ queryKey: APPLICATIONS_QUERY_KEY });
      const previous = queryClient
        .getQueryData<Application[]>(APPLICATIONS_QUERY_KEY)
        ?.find((app) => app.applicationId === applicationId);
      queryClient.setQueryData<Application[]>(APPLICATIONS_QUERY_KEY, (old) =>
        old?.map((app) =>
          app.applicationId === applicationId ? { ...app, status } : app,
        ),
      );
      return { previous };
    },
    onError: (_error, { applicationId, status }, context) => {
      putBack(queryClient, context?.previous, 'status', status);
      onRefused?.(applicationId);
    },
    onSettled: () => refetchAfterLast(queryClient),
  });
};

/**
 * Optimistic interview-date change: the card updates immediately, rolls back on
 * error, and reconverges with the server (onSettled invalidation).
 */
export const useUpdateApplicationInterviewAt = (onRefused?: OnRefused) => {
  const queryClient = useQueryClient();
  return useMutation({
    scope: APPLICATIONS_SCOPE,
    mutationFn: ({
      applicationId,
      interviewAt,
    }: {
      applicationId: string;
      interviewAt: string | null;
    }) => updateApplicationInterviewAt(applicationId, interviewAt),
    onMutate: async ({ applicationId, interviewAt }) => {
      await queryClient.cancelQueries({ queryKey: APPLICATIONS_QUERY_KEY });
      const previous = queryClient
        .getQueryData<Application[]>(APPLICATIONS_QUERY_KEY)
        ?.find((app) => app.applicationId === applicationId);
      queryClient.setQueryData<Application[]>(APPLICATIONS_QUERY_KEY, (old) =>
        old?.map((app) =>
          app.applicationId === applicationId ? { ...app, interviewAt } : app,
        ),
      );
      return { previous };
    },
    onError: (_error, { applicationId, interviewAt }, context) => {
      putBack(queryClient, context?.previous, 'interviewAt', interviewAt);
      onRefused?.(applicationId);
    },
    onSettled: () => refetchAfterLast(queryClient),
  });
};

/**
 * Optimistic rename: the title, sidebar and board show the new name at once,
 * roll back on error, and reconverge with the server. A blank name clears it,
 * as the server does.
 */
export const useRenameApplication = () => {
  const queryClient = useQueryClient();
  return useMutation({
    scope: APPLICATIONS_SCOPE,
    mutationFn: ({
      applicationId,
      customName,
    }: {
      applicationId: string;
      customName: string | null;
    }) => updateApplicationName(applicationId, customName?.trim() || null),
    onMutate: async ({ applicationId, customName }) => {
      await queryClient.cancelQueries({ queryKey: APPLICATIONS_QUERY_KEY });
      const previous = queryClient
        .getQueryData<Application[]>(APPLICATIONS_QUERY_KEY)
        ?.find((app) => app.applicationId === applicationId);
      queryClient.setQueryData<Application[]>(APPLICATIONS_QUERY_KEY, (old) =>
        old?.map((app) =>
          app.applicationId === applicationId
            ? { ...app, customName: customName?.trim() || null }
            : app,
        ),
      );
      return { previous };
    },
    onError: (_error, { customName }, context) => {
      putBack(
        queryClient,
        context?.previous,
        'customName',
        customName?.trim() || null,
      );
    },
    onSettled: () => refetchAfterLast(queryClient),
  });
};

export const useDeleteApplication = () => {
  const queryClient = useQueryClient();
  return useMutation({
    // Same scope as status updates — serialized against them so a delete and a
    // status change on different cards don't run concurrently.
    scope: APPLICATIONS_SCOPE,
    mutationFn: (applicationId: string) => deleteApplication(applicationId),
    onSettled: () => refetchAfterLast(queryClient),
  });
};

/**
 * The server builds the roadmap in the background after creation; if it is
 * still missing, this call generates it, and afterwards returns the cache.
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

/**
 * Marks a talking point "Got it" or hidden (backlog R2). The card changes at
 * once; a failure reloads the roadmap, so the card shows what was saved. The
 * server rewrites the whole roadmap for each change, so the changes of one
 * application run one after another (`scope`): two quick clicks must not
 * overwrite each other.
 */
export const useUpdateTalkingPoint = (applicationId: string) => {
  const queryClient = useQueryClient();
  const queryKey = ['roadmap', applicationId];
  const mutationKey = ['talking-point', applicationId];
  // Set by any failed change, not only the last one (the mutation's own
  // `isError` follows the last call only); cleared by the next change.
  const [saveFailed, setSaveFailed] = useState(false);
  const mutation = useMutation({
    mutationKey,
    scope: { id: `talking-points-${applicationId}` },
    mutationFn: (change: TalkingPointChange) =>
      updateTalkingPoint(applicationId, change),
    onMutate: async (change) => {
      setSaveFailed(false);
      await queryClient.cancelQueries({ queryKey });
      const previous = queryClient.getQueryData<Roadmap>(queryKey);
      if (previous) {
        queryClient.setQueryData<Roadmap>(queryKey, {
          ...previous,
          talking_points: previous.talking_points.map((point) =>
            point.mission === change.mission
              ? {
                  ...point,
                  understood: change.understood ?? point.understood,
                  hidden: change.hidden ?? point.hidden,
                }
              : point,
          ),
        });
      }
    },
    onError: () => {
      setSaveFailed(true);
      // A later change still queued answers with what the server saved; a
      // reload now would only undo it on screen in the meantime.
      if (queryClient.isMutating({ mutationKey }) === 1) {
        queryClient.invalidateQueries({ queryKey });
      }
    },
    onSuccess: (roadmap) => {
      // A later change still queued already shows on the cards: the answer to
      // this one, which does not have it yet, must not undo it.
      if (queryClient.isMutating({ mutationKey }) === 1) {
        queryClient.setQueryData(queryKey, roadmap);
      }
    },
  });
  return { ...mutation, saveFailed };
};

/**
 * The application's simulations, newest first. No automatic retry: a 404
 * (application deleted or not owned) would keep the skeleton up for ~7 s
 * before the error; the error state offers a manual Retry instead.
 */
export const useApplicationSimulations = (applicationId: string) =>
  useQuery({
    queryKey: ['application-simulations', applicationId],
    queryFn: () => fetchSimulations(applicationId),
    retry: false,
  });
