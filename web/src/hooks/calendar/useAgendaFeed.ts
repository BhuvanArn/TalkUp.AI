import {
  createAgendaFeed,
  deleteAgendaFeed,
  getAgendaFeed,
} from '@/services/agenda/http';
import type { AgendaFeed } from '@/services/agenda/types';
import {
  useIsMutating,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';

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
  // The change may be done and its answer lost: only a new read can tell.
  const reload = () => {
    void queryClient.invalidateQueries({ queryKey: FEED_KEY });
  };
  const create = useMutation({
    mutationKey: FEED_KEY,
    mutationFn: (replace: boolean) => createAgendaFeed(replace),
    onSuccess: store,
    onError: reload,
  });
  const remove = useMutation({
    mutationKey: FEED_KEY,
    mutationFn: deleteAgendaFeed,
    onSuccess: () => store(null),
    onError: reload,
  });

  return { query, create, remove };
}

/** Whether the link is being created, replaced or removed. */
export const useIsAgendaFeedChanging = () =>
  useIsMutating({ mutationKey: FEED_KEY }) > 0;
