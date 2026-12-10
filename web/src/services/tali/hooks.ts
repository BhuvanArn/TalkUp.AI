import { useInfiniteQuery, useQuery } from '@tanstack/react-query';

import { getTaliConversation, listTaliConversations } from './http';

/** Query keys of Tali (docs/architecture/tali-agent.md §12). */
export const TALI_KEYS = {
  conversations: ['tali', 'conversations'] as const,
  conversation: (conversationId: string) =>
    ['tali', 'conversation', conversationId] as const,
};

/**
 * One conversation and its messages. The answer stream writes into this cache
 * as it arrives, so the query never refetches on its own: it is read once,
 * when an older conversation is opened.
 */
export const useTaliConversation = (conversationId: string | null) =>
  useQuery({
    queryKey: TALI_KEYS.conversation(conversationId ?? ''),
    queryFn: () => getTaliConversation(conversationId as string),
    enabled: !!conversationId,
    staleTime: Infinity,
    refetchOnWindowFocus: false,
  });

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
