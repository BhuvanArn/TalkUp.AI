import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { isAxiosError } from 'axios';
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
  updateRoadmapTopic,
  updateTalkingPoint,
} from './http';
import type {
  Application,
  ApplicationStatus,
  CreateApplicationInput,
  Roadmap,
  RoadmapTopicChange,
  SimulationSummary,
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

/**
 * Optimistic rename: the title, sidebar and board show the new name at once,
 * roll back on error, and reconverge with the server. A blank name clears it,
 * as the server does.
 */
export const useRenameApplication = () => {
  const queryClient = useQueryClient();
  return useMutation({
    scope: { id: 'applications' },
    mutationFn: ({
      applicationId,
      customName,
    }: {
      applicationId: string;
      customName: string | null;
    }) => updateApplicationName(applicationId, customName?.trim() || null),
    onMutate: async ({ applicationId, customName }) => {
      await queryClient.cancelQueries({ queryKey: APPLICATIONS_QUERY_KEY });
      const previous = queryClient.getQueryData<Application[]>(
        APPLICATIONS_QUERY_KEY,
      );
      queryClient.setQueryData<Application[]>(APPLICATIONS_QUERY_KEY, (old) =>
        old?.map((app) =>
          app.applicationId === applicationId
            ? { ...app, customName: customName?.trim() || null }
            : app,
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
 * The server builds the roadmap in the background after creation; if it is
 * still missing, this call generates it, and afterwards returns the cache.
 * `retry: false` because a cache-miss GET triggers a Groq generation server
 * side — the default 3 retries would fan a transient failure into 3 extra
 * LLM calls. The error state offers a manual Retry (regenerate) instead.
 */
export const useRoadmap = (applicationId: string, { enabled = true } = {}) =>
  useQuery({
    queryKey: ['roadmap', applicationId],
    queryFn: () => fetchRoadmap(applicationId),
    retry: false,
    enabled,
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
 * A mark the candidate leaves on the roadmap (a step, a talking point). The
 * page changes at once; a failure takes that one change back, then reloads the
 * roadmap, so it shows what was saved. The server rewrites the whole roadmap
 * for each mark, so all the marks of one application run one after another
 * (`scope`): two quick clicks must not overwrite each other, whichever part of
 * the page they are on.
 */
const useRoadmapMark = <TChange>(
  applicationId: string,
  {
    save,
    apply,
    undo,
    markOf,
  }: {
    save: (applicationId: string, change: TChange) => Promise<Roadmap>;
    apply: (roadmap: Roadmap, change: TChange) => Roadmap;
    /** The change that puts back what `change` replaces in this roadmap. */
    undo: (roadmap: Roadmap, change: TChange) => TChange;
    /** Names what the change marks: two changes of one mark share it. */
    markOf: (change: TChange) => string;
  },
) => {
  const queryClient = useQueryClient();
  const queryKey = ['roadmap', applicationId];
  const mutationKey = ['roadmap-mark', applicationId];
  // Every failed change, not only the last one (the mutation's own `isError`
  // follows the last call only); cleared by the next change, or once a later
  // change of the same mark is saved.
  const [failed, setFailed] = useState<TChange[]>([]);
  const mutation = useMutation({
    mutationKey,
    scope: { id: `roadmap-marks-${applicationId}` },
    mutationFn: (change: TChange) => save(applicationId, change),
    onMutate: async (change) => {
      setFailed([]);
      await queryClient.cancelQueries({ queryKey });
      const previous = queryClient.getQueryData<Roadmap>(queryKey);
      if (previous) {
        queryClient.setQueryData<Roadmap>(queryKey, apply(previous, change));
      }
      return previous && undo(previous, change);
    },
    onError: (_error, change, undoing) => {
      setFailed((was) => [...was, change]);
      // Not left to the reload below, which may fail too. Only this change:
      // the others still queued stay on the page.
      if (undoing) {
        queryClient.setQueryData<Roadmap>(
          queryKey,
          (now) => now && apply(now, undoing),
        );
      }
      // A later change still queued answers with what the server saved; a
      // reload now would only undo it on screen in the meantime.
      if (queryClient.isMutating({ mutationKey }) === 1) {
        queryClient.invalidateQueries({ queryKey });
      }
    },
    onSuccess: (roadmap, change) => {
      setFailed((was) =>
        was.filter((other) => markOf(other) !== markOf(change)),
      );
      // A later change still queued already shows on the page: the answer to
      // this one, which does not have it yet, must not undo it.
      if (queryClient.isMutating({ mutationKey }) === 1) {
        queryClient.setQueryData(queryKey, roadmap);
      }
    },
  });
  return { ...mutation, failed, saveFailed: failed.length > 0 };
};

/** Marks a talking point "Got it" or hidden (backlog R2). */
export const useUpdateTalkingPoint = (applicationId: string) =>
  useRoadmapMark<TalkingPointChange>(applicationId, {
    save: updateTalkingPoint,
    apply: (roadmap, change) => ({
      ...roadmap,
      talking_points: roadmap.talking_points.map((point) =>
        point.mission === change.mission
          ? {
              ...point,
              understood: change.understood ?? point.understood,
              hidden: change.hidden ?? point.hidden,
            }
          : point,
      ),
    }),
    undo: (roadmap, { mission, ...marks }) => {
      const before = roadmap.talking_points.find(
        (point) => point.mission === mission,
      );
      return {
        mission,
        ...(marks.understood !== undefined && {
          understood: before?.understood,
        }),
        ...(marks.hidden !== undefined && { hidden: before?.hidden }),
      };
    },
    markOf: ({ mission, ...marks }) =>
      [...Object.keys(marks), mission].join(' '),
  });

/** Marks a step of the path ready, or not ready any more. */
export const useUpdateRoadmapTopic = (applicationId: string) =>
  useRoadmapMark<RoadmapTopicChange & { answered?: boolean }>(applicationId, {
    save: (id, { title, ready }) => updateRoadmapTopic(id, { title, ready }),
    apply: (roadmap, change) => ({
      ...roadmap,
      topics: roadmap.topics.map((topic) =>
        topic.title === change.title
          ? {
              ...topic,
              ready: change.ready,
              practice: topic.practice && {
                ...topic.practice,
                answered: change.answered ?? true,
              },
            }
          : topic,
      ),
    }),
    undo: (roadmap, { title }) => {
      const before = roadmap.topics.find((topic) => topic.title === title);
      return {
        title,
        ready: before?.ready ?? false,
        answered: before?.practice?.answered,
      };
    },
    markOf: ({ title }) => title,
  });

/** How often a list with a simulation still being read is loaded again. */
const PATH_REVIEW_POLL_MS = 3000;
/** The same once a read failed: the server or the network may come back. */
const FAILED_POLL_MS = 15_000;

/** The answer's status; 0 without an answer (network), undefined otherwise. */
const statusOf = (error: unknown) =>
  isAxiosError(error) ? (error.response?.status ?? 0) : undefined;

/**
 * The roadmap was not read, but the same read may work in a moment. Not after
 * a 500: a missing roadmap is generated when it is read, and that failed.
 */
const isPassing = (error: unknown) =>
  [0, 429, 502, 503, 504].includes(statusOf(error) ?? -1);

const isReviewing = (simulations?: SimulationSummary[]) =>
  Boolean(simulations?.some(({ pathReviewPending }) => pathReviewPending));

/**
 * The application's simulations, newest first. While the server matches the
 * last one to the steps of the path, the list is read again; once it is done,
 * the roadmap holds the verdicts and is reloaded first, so no page says "done"
 * before it can show them. If that reload fails for a moment, both are read
 * again; after any other failure the list is returned as it is.
 *
 * No automatic retry: a 404 (application deleted or not owned) would keep the
 * skeleton up for ~7 s before the error; the error state offers a manual Retry
 * instead.
 */
export const useApplicationSimulations = (applicationId: string) => {
  const queryClient = useQueryClient();
  const queryKey = ['application-simulations', applicationId];
  return useQuery({
    queryKey,
    queryFn: async () => {
      const was = queryClient.getQueryData<SimulationSummary[]>(queryKey);
      const now = await fetchSimulations(applicationId);
      if (isReviewing(was) && !isReviewing(now)) {
        const roadmapKey = ['roadmap', applicationId];
        // No page shows it, so the line below would only mark it old: the path
        // would open on what it said before the verdicts.
        queryClient.removeQueries({ queryKey: roadmapKey, type: 'inactive' });
        await queryClient.invalidateQueries({ queryKey: roadmapKey });
        // Not thrown by the line above. Failing here keeps the simulation
        // pending in the cache, so the next read tries the roadmap again.
        const failed = queryClient.getQueryState(roadmapKey)?.error;
        if (isPassing(failed)) throw failed;
      }
      return now;
    },
    retry: false,
    refetchInterval: ({ state: { data, error } }) => {
      if (!isReviewing(data)) return false;
      if (!error) return PATH_REVIEW_POLL_MS;
      const status = statusOf(error) ?? 0;
      // Refused (application deleted, signed out): asking again changes nothing,
      // unless it was only too soon (429).
      return status >= 400 && status < 500 && status !== 429
        ? false
        : FAILED_POLL_MS;
    },
  });
};
