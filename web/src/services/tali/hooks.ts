import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { isAxiosError } from 'axios';

import { itemOf, keyOf } from './context';
import {
  deleteTaliConversation,
  deleteTaliHistory,
  getTaliConversation,
  listTaliContextSources,
  listTaliConversations,
} from './http';

/** Query keys of Tali (docs/architecture/tali-agent.md §12). */
export const TALI_KEYS = {
  conversations: ['tali', 'conversations'] as const,
  /** Prefix of every conversation's key */
  allConversations: ['tali', 'conversation'] as const,
  conversation: (conversationId: string) =>
    ['tali', 'conversation', conversationId] as const,
  contextSources: ['tali', 'context-sources'] as const,
};

/** Deletes one conversation: its messages leave the cache, the list reloads. */
export const useDeleteTaliConversation = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (conversationId: string) =>
      deleteTaliConversation(conversationId),
    onSuccess: (_, conversationId) => {
      queryClient.removeQueries({
        queryKey: TALI_KEYS.conversation(conversationId),
      });
      return queryClient.invalidateQueries({
        queryKey: TALI_KEYS.conversations,
      });
    },
  });
};

/** Deletes the whole history: every conversation leaves the cache. */
export const useClearTaliHistory = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => deleteTaliHistory(),
    onSuccess: () => {
      queryClient.removeQueries({ queryKey: TALI_KEYS.allConversations });
      return queryClient.invalidateQueries({
        queryKey: TALI_KEYS.conversations,
      });
    },
  });
};

/**
 * One conversation and its messages. The answer stream writes into this cache
 * as it arrives, so the query never refetches on its own: it is read once,
 * when an older conversation is opened.
 */
export const useTaliConversation = (conversationId: string | null) => {
  const queryClient = useQueryClient();
  const fallback = queryClient.getDefaultOptions().queries?.retry ?? 3;
  return useQuery({
    queryKey: TALI_KEYS.conversation(conversationId ?? ''),
    queryFn: () => getTaliConversation(conversationId as string),
    enabled: !!conversationId,
    staleTime: Infinity,
    refetchOnWindowFocus: false,
    // A deleted conversation will not come back: no retry, the panel goes
    // back to the welcome at once. Other failures retry as the app's default.
    retry: (failures, error) => {
      if (isAxiosError(error) && error.response?.status === 404) return false;
      if (typeof fallback === 'function') return fallback(failures, error);
      return typeof fallback === 'number' ? failures < fallback : fallback;
    },
  });
};

/**
 * The history, page by page, most recent activity first. A conversation that
 * moved to the top meanwhile can come back on a later page: pages are merged
 * by id (§6, « Pagination de la liste »).
 */
export const useTaliConversations = ({ enabled }: { enabled: boolean }) =>
  useInfiniteQuery({
    queryKey: TALI_KEYS.conversations,
    queryFn: ({ pageParam }) => listTaliConversations(pageParam),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    enabled,
    select: (data) => {
      const seen = new Set<string>();
      return data.pages
        .flatMap((p) => p.items)
        .filter(
          (c) => !seen.has(c.conversationId) && seen.add(c.conversationId),
        );
    },
  });

/**
 * What « Ajouter » offers, page by page (§7.4). Read only once the menu opens,
 * and again at the next opening after a minute: a note or a simulation made
 * meanwhile shows up.
 *
 * The cursor is a position: when the applications change between two pages,
 * the next one can repeat rows of the one before (§16, lot 4). A row already
 * there is dropped, by its kind and id.
 */
export const useTaliContextSources = ({ enabled }: { enabled: boolean }) =>
  useInfiniteQuery({
    queryKey: TALI_KEYS.contextSources,
    queryFn: ({ pageParam }) => listTaliContextSources(pageParam),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    enabled,
    staleTime: 60_000,
    select: (data) => {
      const seen = new Set<string>();
      return data.pages
        .flatMap((p) => p.items)
        .filter((s) => {
          const key = keyOf(itemOf(s));
          return !seen.has(key) && !!seen.add(key);
        });
    },
  });
