import { Bubble } from '@/components/atoms/bubble';
import { BubbleProps } from '@/components/atoms/bubble/types';
import { Button } from '@/components/atoms/button';
import { Icon } from '@/components/atoms/icon';
import { ColorPicker } from '@/components/molecules/color-picker';
import { ConfirmModal } from '@/components/molecules/confirm-modal';
import { SaveStatus } from '@/components/molecules/save-status';
import {
  TaliChangedTag,
  useTaliChangedMark,
} from '@/components/molecules/tali-changed-tag';
import { EditorToolbar } from '@/components/organisms/editor-toolbar';
import { useLocale } from '@/hooks/i18n/useLocale';
import { useNoteActions } from '@/hooks/notes/useNoteActions';
import { useNoteAutoSave } from '@/hooks/notes/useNoteAutoSave';
import { useNoteData } from '@/hooks/notes/useNoteData';
import { useNoteFavorite } from '@/hooks/notes/useNoteFavorite';
import { useNoteNavigation } from '@/hooks/notes/useNoteNavigation';
import { useRichTextEditor } from '@/hooks/utils/useRichTextEditor';
import { createAuthGuard } from '@/utils/auth.guards';
import { createFileRoute } from '@tanstack/react-router';
import { EditorContent } from '@tiptap/react';
import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';

export const Route = createFileRoute('/notes/$noteId')({
  beforeLoad: createAuthGuard('/notes/$noteId'),
  loader: async ({ params }) => {
    return { noteId: params.noteId };
  },
  component: NotePage,
});

export function NotePage() {
  const { noteId } = Route.useParams();
  const editorData = useRichTextEditor();

  const { note, setNote, isLoading } = useNoteData(noteId, !!editorData.editor);
  const { t } = useTranslation(['app', 'common']);
  const { intlLocale } = useLocale();
  // Changed by Tali, while its conversation is open: the text it wrote in.
  const tali = useTaliChangedMark('note', noteId, 'inset');

  const { toggleFavorite } = useNoteFavorite();
  const { navigateToNotesList } = useNoteNavigation();

  const {
    isEditing,
    isSavingTitle,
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
  } = useNoteActions(noteId, note, setNote);

  // The field opens focused, from the title or the pencil, so typing edits it
  // and leaving it saves (#277). When it closes on Enter, ✓ or Escape, the
  // focus would fall to the page: it goes back to the title instead. Leaving
  // the field for another control keeps the focus there.
  const titleInputRef = useRef<HTMLInputElement>(null);
  const titleButtonRef = useRef<HTMLButtonElement>(null);
  const wasEditing = useRef(false);
  useEffect(() => {
    if (isEditing) {
      titleInputRef.current?.focus();
    } else if (
      wasEditing.current &&
      (!document.activeElement || document.activeElement === document.body)
    ) {
      titleButtonRef.current?.focus();
    }
    wasEditing.current = isEditing;
  }, [isEditing]);

  const { saveStatus, hasUnsavedChanges, saveNow } = useNoteAutoSave(
    noteId,
    note,
    editorData.editor,
  );

  useEffect(() => {
    const handleKeyDown = async (e: KeyboardEvent) => {
      if (
        e.key === 'Escape' &&
        // Already used, by a dialog that has just closed. The editor marks every
        // Escape as used too, but does nothing with it.
        (!e.defaultPrevented ||
          editorData.editor?.view.dom.contains(e.target as Node)) &&
        !isEditing &&
        !showDeleteModal &&
        !showColorPicker
      ) {
        if (hasUnsavedChanges.current) {
          await saveNow();
        }
        navigateToNotesList();
      }
    };

    window.addEventListener('keydown', handleKeyDown);

    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [
    isEditing,
    showDeleteModal,
    showColorPicker,
    editorData.editor,
    navigateToNotesList,
    hasUnsavedChanges,
    saveNow,
  ]);

  const handleToggleFavorite = async () => {
    if (!note) return;

    await toggleFavorite(noteId, note.is_favorite, (newStatus) => {
      setNote({ ...note, is_favorite: newStatus });
    });
  };

  const handleDeleteNote = async () => {
    const success = await handleDelete();
    if (success) {
      navigateToNotesList();
    }
  };

  if (isLoading || !editorData.editor || !note) {
    return (
      <div className="flex items-center justify-center h-screen">
        <div className="text-center">
          <div
            className="loader"
            style={{
              width: '48px',
              height: '48px',
              borderWidth: '4px',
              margin: '0 auto 16px',
            }}
          />
          <p className="text-text-idle">{t('notes.editor.loading')}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="grid grid-rows-[96px_1fr] px-4 sm:px-8 md:px-16 pt-11 gap-11 h-screen w-full min-w-0">
      <div className="w-full min-w-0 flex flex-col justify-center">
        <div className="flex justify-between items-center w-full min-w-0 flex-wrap gap-4">
          <div className="flex items-center gap-4">
            <div className="relative">
              <button
                onClick={() => setShowColorPicker(!showColorPicker)}
                className="hover:opacity-80 transition-opacity cursor-pointer"
                title={t('notes.editor.changeColor')}
              >
                <Bubble size="md" color={note.color as BubbleProps['color']} />
              </button>
              <ColorPicker
                currentColor={note.color as BubbleProps['color']}
                onColorSelect={handleColorChange}
                onClose={() => setShowColorPicker(false)}
                isOpen={showColorPicker}
              />
            </div>
            {isEditing ? (
              <div className="flex items-center gap-2">
                <input
                  ref={titleInputRef}
                  type="text"
                  aria-label={t('notes.editor.titleLabel')}
                  value={editedTitle}
                  // The server's limit (UpdateNoteDto).
                  maxLength={255}
                  readOnly={isSavingTitle}
                  onChange={(e) => setEditedTitle(e.target.value)}
                  onBlur={handleTitleBlur}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleTitleSave();
                    if (e.key === 'Escape') {
                      handleTitleCancel();
                      e.preventDefault();
                      e.stopPropagation();
                    }
                  }}
                  className="text-h1 text-text-idle bg-transparent border-b-2 border-accent focus:outline-none"
                />
                <Button
                  variant="text"
                  color="accent"
                  className="p-2"
                  onClick={handleTitleSave}
                  title={t('notes.editor.saveTitle')}
                >
                  <Icon icon="check" />
                </Button>
              </div>
            ) : (
              <>
                <h1 className="text-h1 text-text-idle border-b-2 border-white">
                  {/* The title opens its field, like the pencil. Its name stays
                      the visible title; the title attribute describes it. */}
                  <button
                    ref={titleButtonRef}
                    type="button"
                    onClick={handleTitleEdit}
                    title={t('notes.editor.editTitle')}
                    className="cursor-text rounded-button text-left hover:bg-surface-hover focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none"
                  >
                    {note.title}
                  </button>
                </h1>
                <Button
                  variant="text"
                  color="black"
                  className="p-2"
                  title={t('notes.editor.editTitle')}
                  onClick={handleTitleEdit}
                >
                  <Icon icon="pencil" />
                </Button>
              </>
            )}
          </div>
          <div className="flex gap-2 items-center">
            <SaveStatus status={saveStatus} />
            <div className="h-6 w-px bg-border mx-2" />
            <Button
              variant="text"
              color="black"
              title={t('notes.editor.share')}
            >
              <Icon icon="share" />
              <span className="hidden sm:inline">
                {t('notes.editor.shareLabel')}
              </span>
            </Button>
            <Button
              variant="text"
              color={note.is_favorite ? 'accent' : 'black'}
              title={
                note.is_favorite
                  ? t('notes.favorites.remove')
                  : t('notes.favorites.add')
              }
              onClick={handleToggleFavorite}
            >
              <Icon icon="bookmark" filled={note.is_favorite} />
              <span className="hidden sm:inline">
                {note.is_favorite
                  ? t('notes.favorites.favorited')
                  : t('notes.favorites.favorite')}
              </span>
            </Button>
            <Button
              variant="text"
              color="error"
              title={t('notes.editor.delete')}
              onClick={() => setShowDeleteModal(true)}
            >
              <Icon icon="delete" />
              <span className="hidden sm:inline">
                {t('common:actions.delete')}
              </span>
            </Button>
          </div>
        </div>
        <p className="text-text-idle text-body-m mt-2">
          {t('notes.editor.lastUpdated', {
            date: new Date(note.updated_at).toLocaleString(intlLocale),
          })}
        </p>
        {tali.change && (
          <TaliChangedTag kind="note" change={tali.change} className="mt-2" />
        )}
      </div>
      <div className="grid grid-rows-[40px_1fr] bg-note-card rounded-t-[20px] px-6 pt-4 pb-0 gap-3 w-full min-w-0 h-full overflow-hidden">
        <div className="bg-white rounded-[10px] w-full min-w-0">
          <EditorToolbar {...editorData} />
        </div>
        <div
          className={`bg-white rounded-t-[10px] w-full min-w-0 overflow-y-auto p-6 ${tali.className}`}
        >
          <EditorContent editor={editorData.editor} />
        </div>
      </div>

      <ConfirmModal
        isOpen={showDeleteModal}
        title={t('notes.deleteModal.title')}
        message={t('notes.deleteModal.message')}
        confirmLabel={t('common:actions.delete')}
        cancelLabel={t('common:actions.cancel')}
        confirmColor="error"
        icon="trash"
        onConfirm={() => {
          setShowDeleteModal(false);
          handleDeleteNote();
        }}
        onCancel={() => setShowDeleteModal(false)}
      />
    </div>
  );
}
