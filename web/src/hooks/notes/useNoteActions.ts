import type { BubbleProps } from '@/components/atoms/bubble/types';
import { useNotesList } from '@/hooks/notes/useNotesList';
import { deleteNote, updateNote } from '@/services/notes/http';
import type { Note } from '@/services/notes/types';
import i18next from 'i18next';
import { useRef, useState } from 'react';
import toast from 'react-hot-toast';

const TITLE_SAVE_ERROR_TOAST = 'note-title-save-error';

/** Custom hook for managing note actions */
export const useNoteActions = (
  noteId: string,
  note: Note | null,
  setNote: (note: Note) => void,
) => {
  const { updateNoteInList, deleteNoteFromList } = useNotesList();
  const [isEditing, setIsEditing] = useState(false);
  const [editedTitle, setEditedTitle] = useState(note?.title || '');
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [showColorPicker, setShowColorPicker] = useState(false);
  // Escape cancels; the blur that may follow must not save what was cancelled.
  const titleCancelled = useRef(false);
  // Enter or ✓ then the field's blur (or blur then ✓) would save twice. The
  // state makes the field read-only meanwhile, so nothing typed is dropped.
  const titleSave = useRef<Promise<boolean> | null>(null);
  const [isSavingTitle, setIsSavingTitle] = useState(false);

  const handleTitleEdit = () => {
    if (note) {
      titleCancelled.current = false;
      setEditedTitle(note.title);
      setIsEditing(true);
    }
  };

  /** The field holds a title that is not stored, or not yet. */
  const isTitleChanged =
    isEditing &&
    !!note &&
    editedTitle.trim() !== '' &&
    editedTitle !== note.title;

  /** Saves the title (Enter, ✓, or leaving the field). Nothing is sent when it
   * is unchanged; an empty title keeps the previous one. On failure a toast
   * says so and the field stays open. Gives whether nothing is left to save. */
  const handleTitleSave = async (): Promise<boolean> => {
    if (titleSave.current) return titleSave.current;
    if (!note) return true;
    if (!isTitleChanged) {
      setEditedTitle(note.title);
      setIsEditing(false);
      return true;
    }

    setIsSavingTitle(true);
    titleSave.current = storeTitle(note);
    return titleSave.current;
  };

  const storeTitle = async (note: Note): Promise<boolean> => {
    try {
      const stored = await updateNote(noteId, { title: editedTitle });
      updateNoteInList(noteId, { title: editedTitle });
      setNote({
        ...note,
        title: editedTitle,
        updated_at: stored?.updated_at ?? note.updated_at,
      });
      setIsEditing(false);
      return true;
    } catch (err) {
      // The field stays open with what was typed, so the user can retry. The
      // id keeps one toast on screen when several attempts fail in a row.
      console.error('Error updating title:', err);
      toast.error(i18next.t('app:notes.editor.titleSaveError'), {
        id: TITLE_SAVE_ERROR_TOAST,
      });
      return false;
    } finally {
      titleSave.current = null;
      setIsSavingTitle(false);
    }
  };

  /** Leaving the title field keeps what was typed, unless Escape cancelled it. */
  const handleTitleBlur = () => {
    if (titleCancelled.current) {
      titleCancelled.current = false;
      return;
    }
    void handleTitleSave();
  };

  /** Escape is ignored while a save is in flight: the title it would restore
   * may be replaced by the save, or the failure would ask to retry a closed
   * field. */
  const handleTitleCancel = () => {
    if (note && !titleSave.current) {
      titleCancelled.current = true;
      setEditedTitle(note.title);
      setIsEditing(false);
    }
  };

  const handleColorChange = async (color: BubbleProps['color']) => {
    if (!note) return;

    try {
      const stored = await updateNote(noteId, { color: color as string });
      updateNoteInList(noteId, { color: color as string });
      setNote({
        ...note,
        color: color as string,
        updated_at: stored?.updated_at ?? note.updated_at,
      });
      setShowColorPicker(false);
    } catch (err) {
      console.error('Error updating color:', err);
    }
  };

  const handleDelete = async () => {
    try {
      await deleteNote(noteId);
      deleteNoteFromList(noteId);
      return true;
    } catch (err) {
      console.error('Error deleting note:', err);
      return false;
    }
  };

  return {
    isEditing,
    isSavingTitle,
    isTitleChanged,
    editedTitle,
    setEditedTitle,
    showDeleteModal,
    setShowDeleteModal,
    showColorPicker,
    setShowColorPicker,
    handleTitleEdit,
    handleTitleSave,
    handleTitleBlur,
    handleTitleCancel,
    handleColorChange,
    handleDelete,
  };
};
