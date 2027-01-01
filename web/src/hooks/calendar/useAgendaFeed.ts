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
  const change = {
    mutationKey: FEED_KEY,
    // Offline, it fails at once instead of waiting: the dialog, which stays
    // open while the link changes, can say so.
    networkMode: 'always',
    // The read asked by a failure may still run when the person tries again:
    // it would show a link that is being replaced.
    onMutate: () => queryClient.cancelQueries({ queryKey: FEED_KEY }),
    onError: reload,
  } as const;
  const create = useMutation({
    ...change,
    mutationFn: (replace: boolean) => createAgendaFeed(replace),
    onSuccess: store,
  });
  const remove = useMutation({
    ...change,
    mutationFn: deleteAgendaFeed,
    onSuccess: () => store(null),
  });

  return { query, create, remove };
}

/** Whether the link is being created, replaced or removed. */
export const useIsAgendaFeedChanging = () =>
  useIsMutating({ mutationKey: FEED_KEY }) > 0;
