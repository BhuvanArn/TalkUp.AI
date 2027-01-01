import { getUserNotes } from '@/services/notes/http';
import { useQuery } from '@tanstack/react-query';

import { sortNotes } from './useNotesList';

/** Notes of an application, to read only, in the order of the Notes page. */
export const useApplicationNotes = (applicationId: string) =>
  useQuery({
    queryKey: ['application-notes', applicationId],
    queryFn: () => getUserNotes({ applicationId }),
    select: sortNotes,
  });
