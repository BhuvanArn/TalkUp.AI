import type { SaveStatusType } from '@/components/molecules/save-status';
import { updateNote } from '@/services/notes/http';
import type { Note } from '@/services/notes/types';
import type { Editor } from '@tiptap/react';
import { useEffect, useRef, useState } from 'react';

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

  useEffect(() => {
    if (editor && note?.content) {
      // The same note read again (Tali added to it) while the user has typing
      // not saved yet: keep the typing. The autosave then writes it over
      // Tali's addition, whose Undo says the note has changed since.
      if (loadedNoteId.current === note.note_id && hasUnsavedChanges.current)
        return;
      loadedNoteId.current = note.note_id;
      // Loading the note is not an edit. TipTap 3 emits `update` by default,
      // which marked every opened note unsaved and saved it unchanged. Out of
      // the undo history too: a Ctrl+Z right after opening would empty the
      // editor, and the autosave would then save the note empty. The baseline
      // is the editor's own HTML, which can differ from the stored string
      // once TipTap has normalised it.
      editor
        .chain()
        .setMeta('addToHistory', false)
        .setContent(note.content, { emitUpdate: false })
        .run();
      lastSavedContent.current = editor.getHTML();
    }
  }, [editor, note?.content, note?.note_id]);

  useEffect(() => {
    const saveNote = async () => {
      if (!note || !hasUnsavedChanges.current || !editor) return;
      // One save at a time: the next tick picks up what was typed meanwhile.
      if (savePromiseRef.current) return;

      const savePromise = (async () => {
        try {
          setSaveStatus('saving');
          const content = editor.getHTML();

          await updateNote(noteId, { content });

          lastSavedContent.current = content;
          // Typed while the request was out: still unsaved, or the last
          // keystrokes would never be sent.
          if (editor.getHTML() === content) {
            hasUnsavedChanges.current = false;
            setSaveStatus('saved');
          } else {
            setSaveStatus('unsaved');
          }
        } catch (err) {
          console.error('Error saving note:', err);
          setSaveStatus('error');
        }
      })();

      savePromiseRef.current = savePromise;
      try {
        await savePromise;
      } finally {
        if (savePromiseRef.current === savePromise)
          savePromiseRef.current = null;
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
  }, [noteId, note, editor]);

  useEffect(() => {
    if (!editor) return;

    const handleUpdate = () => {
      const currentContent = editor?.getHTML() || '';
      if (currentContent !== lastSavedContent.current) {
        hasUnsavedChanges.current = true;
        setSaveStatus('unsaved');
      }
    };

    editor.on('update', handleUpdate);

    return () => {
      editor?.off('update', handleUpdate);
    };
  }, [editor]);

  useEffect(() => {
    return () => {
      (async () => {
        try {
          if (savePromiseRef.current) {
            await savePromiseRef.current.catch(() => undefined);
          }

          if (note && editor && hasUnsavedChanges.current) {
            const content = editor.getHTML();
            await updateNote(noteId, { content });
          }
        } catch (err) {
          console.error('Error saving note on unmount:', err);
        }
      })();
    };
  }, [note, editor, noteId]);

  const saveNow = async () => {
    if (!note || !editor) return;

    try {
      setSaveStatus('saving');
      const content = editor.getHTML();

      const savePromise = (async () => {
        await updateNote(noteId, { content });
      })();

      savePromiseRef.current = savePromise;
      await savePromise;
      setSaveStatus('saved');
      savePromiseRef.current = null;
    } catch (err) {
      console.error('Error saving note before exit:', err);
    }
  };

  return {
    saveStatus,
    hasUnsavedChanges,
    saveNow,
  };
};
