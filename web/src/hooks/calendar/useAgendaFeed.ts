import {
  useIsShareLinkChanging,
  useShareLink,
} from '@/hooks/share/useShareLink';
import {
  createAgendaFeed,
  deleteAgendaFeed,
  getAgendaFeed,
} from '@/services/agenda/http';

const FEED_KEY = ['agenda', 'feed'] as const;

/** The private calendar link: read, created or replaced, removed. */
export const useAgendaFeed = () =>
  useShareLink(FEED_KEY, {
    read: getAgendaFeed,
    create: createAgendaFeed,
    remove: deleteAgendaFeed,
  });

/** Whether the link is being created, replaced or removed. */
export const useIsAgendaFeedChanging = () => useIsShareLinkChanging(FEED_KEY);
