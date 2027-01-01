import { httpErrorKind } from '@/utils/error';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { QueryClient } from '@tanstack/react-query';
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
    onSuccess: (created) => {
      // The path page opens right after: it needs the name and when the
      // writing started before the list is read again (when it was read at all:
      // a list of one would pass for the whole). An offer analyzed before comes
      // back as the same application, and its old path may still be in the cache.
      queryClient.setQueryData<Application[]>(
        APPLICATIONS_QUERY_KEY,
        (old) =>
          old && [
            created,
            ...old.filter((app) => app.applicationId !== created.applicationId),
          ],
      );
      queryClient.removeQueries({
        queryKey: ['roadmap', created.applicationId],
      });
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
 * `retry: false` because a cache-miss GET triggers an LLM generation server
 * side — the default 3 retries would fan a transient failure into 3 extra
 * LLM calls. The error state offers a manual Retry, the same call, instead.
 *
 * When the server says the writing failed, the list in the cache forgets when
 * it started: the next one would be counted from there until the list is read
 * again. Done here and not in the page, which may have been left by then. The
 * list is read again too: an answer on its way could bring that start back.
 * Except while a change of the list is being sent, whose own refetch does it.
 */
export const useRoadmap = (applicationId: string, { enabled = true } = {}) => {
  const queryClient = useQueryClient();
  return useQuery({
    queryKey: ['roadmap', applicationId],
    queryFn: async () => {
      try {
        return await fetchRoadmap(applicationId);
      } catch (error) {
        if (httpErrorKind(error) === 'server') {
          queryClient.setQueryData<Application[]>(
            APPLICATIONS_QUERY_KEY,
            (old) =>
              old?.map((app) =>
                app.applicationId === applicationId
                  ? { ...app, roadmapStartedAt: null }
                  : app,
              ),
          );
          const listChanges = queryClient.isMutating({
            predicate: ({ options }) =>
              options.scope?.id === APPLICATIONS_SCOPE.id,
          });
          if (listChanges === 0) {
            queryClient.invalidateQueries({ queryKey: APPLICATIONS_QUERY_KEY });
          }
        }
        throw error;
      }
    },
    enabled,
    retry: false,
  });
};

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
