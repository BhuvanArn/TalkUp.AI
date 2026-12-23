import {
  createAgendaFeed,
  deleteAgendaFeed,
  getAgendaFeed,
} from '@/services/agenda/http';
import type { AgendaFeed } from '@/services/agenda/types';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

const FEED_KEY = ['agenda', 'feed'] as const;

/** The private calendar link: read, created or replaced, removed. */
export function useAgendaFeed() {
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: FEED_KEY, queryFn: getAgendaFeed });
  const store = async (feed: AgendaFeed | null) => {
    // A read still in flight would bring the previous link back.
    await queryClient.cancelQueries({ queryKey: FEED_KEY });
    queryClient.setQueryData(FEED_KEY, feed);
  };
  const create = useMutation({
    mutationFn: createAgendaFeed,
    onSuccess: store,
  });
  const remove = useMutation({
    mutationFn: deleteAgendaFeed,
    onSuccess: () => store(null),
  });

  return { query, create, remove };
}
