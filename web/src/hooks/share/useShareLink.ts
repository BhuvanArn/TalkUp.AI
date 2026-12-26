import {
  type QueryKey,
  useIsMutating,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';

/** How a private link is read, created and removed. `null`: there is none. */
export interface ShareLinkSource<T> {
  read: () => Promise<T | null>;
  /** `replace`: a new link, and the previous one stops working. */
  create: (replace: boolean) => Promise<T>;
  remove: () => Promise<void>;
}

/** A private link the person owns: read, created or replaced, removed. */
export function useShareLink<T>(
  queryKey: QueryKey,
  source: ShareLinkSource<T>,
) {
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey, queryFn: () => source.read() });
  const store = async (link: T | null) => {
    // A read still in flight would bring the previous link back.
    await queryClient.cancelQueries({ queryKey });
    queryClient.setQueryData(queryKey, link);
  };
  // The change may be done and its answer lost: only a new read can tell.
  const reload = () => {
    void queryClient.invalidateQueries({ queryKey });
  };
  const change = {
    mutationKey: queryKey,
    // Offline, it fails at once instead of waiting: the dialog, which stays
    // open while the link changes, can say so.
    networkMode: 'always',
    // The read asked by a failure may still run when the person tries again:
    // it would show a link that is being replaced.
    onMutate: () => queryClient.cancelQueries({ queryKey }),
    onError: reload,
  } as const;
  const create = useMutation({
    ...change,
    mutationFn: (replace: boolean) => source.create(replace),
    onSuccess: store,
  });
  const remove = useMutation({
    ...change,
    mutationFn: () => source.remove(),
    onMutate: () => {
      // A change that failed before is not the news once sharing stops.
      create.reset();
      return change.onMutate();
    },
    onSuccess: () => store(null),
  });

  return { query, create, remove };
}

/** Whether the link is being created, replaced or removed. */
export const useIsShareLinkChanging = (queryKey: QueryKey) =>
  useIsMutating({ mutationKey: queryKey }) > 0;
