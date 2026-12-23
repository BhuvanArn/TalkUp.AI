import type { NotesSearch } from '@/utils/notesSearch';
import { useRouter } from '@tanstack/react-router';

/**
 * Goes from the notes to one of them and back. `search` is the list the person
 * is in: it follows them into the note, so that going back finds it again.
 */
export const useNoteNavigation = (search: NotesSearch = {}) => {
  const router = useRouter();

  const navigateToNote = (noteId: string) => {
    router.navigate({ to: '/notes/$noteId', params: { noteId }, search });
  };

  const navigateToNotesList = () => {
    router.navigate({ to: '/notes', search });
  };

  return {
    navigateToNote,
    navigateToNotesList,
  };
};
