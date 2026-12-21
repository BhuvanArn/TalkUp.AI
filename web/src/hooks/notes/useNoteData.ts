import { getNoteById } from '@/services/notes/http';
import type { Note } from '@/services/notes/types';
import useTaliChangesStore from '@/stores/useTaliChangesStore';
import { useEffect, useRef, useState } from 'react';

/** Custom hook for managing note data */
export const useNoteData = (noteId: string, editorReady: boolean) => {
  const [note, setNote] = useState<Note | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    const fetchNote = async () => {
      try {
        setIsLoading(true);
        const fetchedNote = await getNoteById(noteId);
        setNote(fetchedNote);
      } catch (err) {
        console.error('Error fetching note:', err);
      } finally {
        setIsLoading(false);
      }
    };

    if (editorReady) {
      fetchNote();
    }
  }, [noteId, editorReady]);

  // Tali changed a note (added to it, or undid that): read this one again,
  // without the loading screen. The editor takes the new content, unless
  // the user has typing not saved yet (see useNoteAutoSave).
  const notesRevision = useTaliChangesStore((s) => s.notesRevision);
  const seenRevision = useRef(notesRevision);
  useEffect(() => {
    if (seenRevision.current === notesRevision) return;
    seenRevision.current = notesRevision;
    if (!editorReady) return;
    let ignore = false;
    const refresh = async () => {
      try {
        const fetched = await getNoteById(noteId);
        if (!ignore) {
          setNote(fetched);
        }
      } catch (err) {
        console.error('Error refreshing note:', err);
      }
    };
    void refresh();
    return () => {
      ignore = true;
    };
  }, [notesRevision, noteId, editorReady]);

  return {
    note,
    setNote,
    isLoading,
  };
};
