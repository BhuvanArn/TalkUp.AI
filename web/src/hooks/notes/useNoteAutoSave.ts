import type { SaveStatusType } from '@/components/molecules/save-status';
import { updateNote } from '@/services/notes/http';
import type { Note } from '@/services/notes/types';
import type { Editor } from '@tiptap/react';
import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * The page each note was last typed in. A page left while its save was stuck
 * must not send its older text over what was typed since.
 */
const lastWriter = new Map<string, object>();

/**
 * Saves the note's content as it is typed. The title is not sent: it is saved
 * by the title field itself (Enter, the check button, or leaving the field),
 * so a title being typed, or cancelled with Escape, is never saved from here.
 */
export const useNoteAutoSave = (
  noteId: string,
  note: Note | null,
  editor: Editor | null,
) => {
  const [saveStatus, setSaveStatus] = useState<SaveStatusType>('saved');
  const hasUnsavedChanges = useRef(false);
  const autoSaveInterval = useRef<NodeJS.Timeout | null>(null);
  const lastSavedContent = useRef('');
  const savePromiseRef = useRef<Promise<void> | null>(null);
  const loadedNoteId = useRef<string | null>(null);
  const writer = useRef({}).current;
  /** When the server stored this hook's last save, and of which note. */
  const lastSave = useRef<{ noteId: string; at: number } | null>(null);
  /** The same, for the page: `note.updated_at` is from when it was read. */
  const [saved, setSaved] = useState<{ noteId: string; at: string }>();
  // Read in the load below without making a new `updated_at` alone (a title
  // saved) load the same content again, which would move the cursor.
  const updatedAt = useRef(note?.updated_at);
  updatedAt.current = note?.updated_at;

  const recordSave = useCallback(
    (stored: Note | undefined) => {
      if (stored?.updated_at) {
        lastSave.current = { noteId, at: Date.parse(stored.updated_at) };
        setSaved({ noteId, at: stored.updated_at });
      }
    },
    [noteId],
  );

  /** Stores the text on screen. What was typed meanwhile is still unsaved. */
  const send = useCallback(
    async (editor: Editor) => {
      setSaveStatus('saving');
      const content = editor.getHTML();
      recordSave(await updateNote(noteId, { content }));
      lastSavedContent.current = content;
      hasUnsavedChanges.current = editor.getHTML() !== content;
      setSaveStatus(hasUnsavedChanges.current ? 'unsaved' : 'saved');
    },
    [noteId, recordSave],
  );

  const loadedId = note?.note_id;
  const content = note?.content;
  useEffect(() => {
    if (!editor || !loadedId) return;
    // The same note read again (Tali added to it, or undid that) is not taken
    // over the user's typing: not while some is unsaved, nor when the read
    // is older than a save of that typing (sent while the read was out). The
    // autosave then writes the typing over Tali's addition, whose Undo says
    // the note has changed since. An Undo pressed within that second is
    // overwritten the same way: the typing wins.
    if (loadedNoteId.current === loadedId) {
      if (hasUnsavedChanges.current) return;
      const last = lastSave.current;
      if (
        last?.noteId === loadedId &&
        updatedAt.current &&
        Date.parse(updatedAt.current) < last.at
      ) {
        return;
      }
    }
    loadedNoteId.current = loadedId;
    if (content) {
      // Loading the note is not an edit. TipTap 3 emits `update` by default,
      // which marked every opened note unsaved and saved it unchanged. Out of
      // the undo history too: a Ctrl+Z right after opening would empty the
      // editor, and the autosave would then save the note empty. The baseline
      // is the editor's own HTML, which can differ from the stored string
      // once TipTap has normalised it.
      editor
        .chain()
        .setMeta('addToHistory', false)
        .setContent(content, { emitUpdate: false })
        .run();
      lastSavedContent.current = editor.getHTML();
    }
  }, [editor, content, loadedId]);

  useEffect(() => {
    const saveNote = async () => {
      if (!note || !hasUnsavedChanges.current || !editor) return;
      // One save at a time: the next tick picks up what was typed meanwhile.
      if (savePromiseRef.current) return;

      const savePromise = (async () => {
        try {
          await send(editor);
        } catch (err) {
          console.error('Error saving note:', err);
          setSaveStatus('error');
        }
      })();

      savePromiseRef.current = savePromise;
      try {
        await savePromise;
      } finally {
        if (savePromiseRef.current === savePromise) {
          savePromiseRef.current = null;
        }
      }
    };

    autoSaveInterval.current = setInterval(() => {
      void saveNote();
    }, 1000);

    return () => {
      if (autoSaveInterval.current) {
        clearInterval(autoSaveInterval.current);
      }
    };
  }, [note, editor, send]);

  useEffect(() => {
    if (!editor) return;

    const handleUpdate = () => {
      const currentContent = editor?.getHTML() || '';
      if (currentContent !== lastSavedContent.current) {
        hasUnsavedChanges.current = true;
        lastWriter.set(noteId, writer);
        setSaveStatus('unsaved');
      }
    };

    editor.on('update', handleUpdate);

    return () => {
      editor?.off('update', handleUpdate);
    };
  }, [editor, noteId, writer]);

  useEffect(() => {
    return () => {
      (async () => {
        try {
          if (savePromiseRef.current) {
            await savePromiseRef.current.catch(() => undefined);
          }

          if (
            note &&
            editor &&
            hasUnsavedChanges.current &&
            lastWriter.get(noteId) === writer
          ) {
            const content = editor.getHTML();
            await updateNote(noteId, { content });
          }
        } catch (err) {
          console.error('Error saving note on unmount:', err);
        }
      })();
    };
  }, [note, editor, noteId, writer]);

  /** Saves before leaving. Gives whether everything typed is stored. */
  const saveNow = async (): Promise<boolean> => {
    if (!note || !editor) return true;

    await savePromiseRef.current?.catch(() => undefined);
    // Again for what is typed while a save is out.
    while (hasUnsavedChanges.current) {
      if (lastWriter.get(noteId) !== writer) return false;
      try {
        savePromiseRef.current = send(editor);
        await savePromiseRef.current;
      } catch (err) {
        console.error('Error saving note before exit:', err);
        setSaveStatus('error');
        return false;
      } finally {
        savePromiseRef.current = null;
      }
    }
    return true;
  };

  return {
    saveStatus,
    savedAt: saved?.noteId === noteId ? saved.at : undefined,
    hasUnsavedChanges,
    saveNow,
  };
};
