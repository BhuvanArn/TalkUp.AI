import { getUserNotes } from '@/services/notes/http';
import { type Note, getNoteKind } from '@/services/notes/types';
import { useQuery } from '@tanstack/react-query';

/** What was prepared for the job first, then past simulations; newest first. */
function sortNotes(notes: Note[]): Note[] {
  const rank = (note: Note) => (getNoteKind(note) === 'simulation' ? 1 : 0);
  return [...notes].sort(
    (a, b) =>
      rank(a) - rank(b) || Date.parse(b.updated_at) - Date.parse(a.updated_at),
  );
}

/** Notes of an application, to read only. */
export const useApplicationNotes = (applicationId: string) =>
  useQuery({
    queryKey: ['application-notes', applicationId],
    queryFn: () => getUserNotes({ applicationId }),
    select: sortNotes,
  });
