import { getUserNotes } from '@/services/notes/http';
import type { Note } from '@/services/notes/types';
import useTaliChangesStore from '@/stores/useTaliChangesStore';
import type { ParseKeys } from 'i18next';
import { useEffect, useRef, useState } from 'react';

/** Favourites first, then the last changed. */
export const sortNotes = (notes: Note[]) => {
  return [...notes].sort((a, b) => {
    if (a.is_favorite && !b.is_favorite) return -1;
    if (!a.is_favorite && b.is_favorite) return 1;
    return new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime();
  });
};

/**
 * Custom hook for managing the notes list.
 *
 * @param applicationId When set, only fetch notes for that application (its
 *   application-scoped and in-simulation notes) — used by the roadmap "My
 *   notes" deep-link. When undefined, fetch all of the user's notes.
 */
export const useNotesList = (applicationId?: string) => {
  const [notes, setNotes] = useState<Note[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  // A translation key, not text: the route translates it at render so it
  // follows a language switch.
  const [error, setError] = useState<ParseKeys<'app'> | null>(null);
  // Bumped when Tali changed notes: the list is read again, without its
  // loading state (the cards stay while it loads).
  const notesRevision = useTaliChangesStore((s) => s.notesRevision);
  const loaded = useRef<string | undefined | null>(null);

  useEffect(() => {
    // Guard against out-of-order responses when applicationId changes while a
    // fetch is in flight (scoped <-> unscoped on the same mounted route): only
    // the latest effect run may commit its result.
    let ignore = false;
    const silent = loaded.current === (applicationId ?? '');
    const fetchNotes = async () => {
      try {
        if (!silent) setIsLoading(true);
        setError(null);
        const fetchedNotes = await getUserNotes(
          applicationId ? { applicationId } : undefined,
        );
        if (ignore) return;
        const sortedNotes = sortNotes(fetchedNotes);
        setNotes(sortedNotes);
        loaded.current = applicationId ?? '';
      } catch (err) {
        if (ignore) return;
        console.error('Error fetching notes:', err);
        setError('notes.errors.load');
      } finally {
        if (!ignore) setIsLoading(false);
      }
    };

    fetchNotes();
    return () => {
      ignore = true;
    };
  }, [applicationId, notesRevision]);

  const addNote = (note: Note) => {
    setNotes((prevNotes) => [note, ...prevNotes]);
  };

  const updateNoteInList = (noteId: string, updates: Partial<Note>) => {
    setNotes((prevNotes) => {
      const updatedNotes = prevNotes.map((n) =>
        n.note_id === noteId ? { ...n, ...updates } : n,
      );
      return sortNotes(updatedNotes);
    });
  };

  const revertNoteInList = (noteId: string, originalNote: Note) => {
    setNotes((prevNotes) => {
      const revertedNotes = prevNotes.map((n) =>
        n.note_id === noteId ? originalNote : n,
      );
      return sortNotes(revertedNotes);
    });
  };

  const deleteNoteFromList = (noteId: string) => {
    setNotes((prevNotes) => prevNotes.filter((n) => n.note_id !== noteId));
  };

  return {
    notes,
    isLoading,
    error,
    setError,
    addNote,
    updateNoteInList,
    revertNoteInList,
    deleteNoteFromList,
  };
};
