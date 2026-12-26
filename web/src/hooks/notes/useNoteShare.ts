import {
  useIsShareLinkChanging,
  useShareLink,
} from '@/hooks/share/useShareLink';
import {
  createNoteShare,
  deleteNoteShare,
  getNoteShare,
} from '@/services/notes/share';

const shareKey = (noteId: string) => ['notes', noteId, 'share'] as const;

/** The link that lets anyone read one note: read, created, removed. */
export const useNoteShare = (noteId: string) =>
  useShareLink(shareKey(noteId), {
    read: () => getNoteShare(noteId),
    create: () => createNoteShare(noteId),
    remove: () => deleteNoteShare(noteId),
  });

/** Whether the link is being created or removed. */
export const useIsNoteShareChanging = (noteId: string) =>
  useIsShareLinkChanging(shareKey(noteId));
