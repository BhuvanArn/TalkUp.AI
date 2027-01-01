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
import NoteShareDialog from '@/components/organisms/note-share-dialog';
import { useLocale } from '@/hooks/i18n/useLocale';
import { useLeaveNote } from '@/hooks/notes/useLeaveNote';
import { useNoteActions } from '@/hooks/notes/useNoteActions';
import { useNoteAutoSave } from '@/hooks/notes/useNoteAutoSave';
import { useNoteData } from '@/hooks/notes/useNoteData';
import { useNoteFavorite } from '@/hooks/notes/useNoteFavorite';
import { useNoteNavigation } from '@/hooks/notes/useNoteNavigation';
import { useNoteShare } from '@/hooks/notes/useNoteShare';
import { useRichTextEditor } from '@/hooks/utils/useRichTextEditor';
import { createAuthGuard } from '@/utils/auth.guards';
import { noteCopy } from '@/utils/noteClipboard';
import { type NotesSearch, validateNotesSearch } from '@/utils/notesSearch';
import { Link, createFileRoute } from '@tanstack/react-router';
import { EditorContent } from '@tiptap/react';
import { type MouseEvent, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

export const Route = createFileRoute('/notes/$noteId')({
  // The list the note was opened from, to go back to it.
  validateSearch: validateNotesSearch,
  beforeLoad: createAuthGuard('/notes/$noteId'),
  loader: async ({ params }) => {
    return { noteId: params.noteId };
  },
  // Another note, another page: what is typed in one never reaches the next.
  remountDeps: ({ params }) => params.noteId,
  component: NotePage,
});

const SHEET = 'bg-white'; // design-ok: bg-white is the signed-in page surface (the darkest navy in dark), as before

/** Back to the list the note was opened from. */
function BackLink({
  search,
  onClick,
}: {
  search: NotesSearch;
  onClick: (event: MouseEvent) => void;
}) {
  const { t } = useTranslation('app');
  return (
    <Link
      to="/notes"
      search={search}
      onClick={onClick}
      className="text-button-m text-text-weak hover:text-text focus-ring inline-flex min-h-10 min-w-0 items-center gap-1 rounded-sm"
    >
      <Icon
        icon="arrow-left"
        size="sm"
        aria-hidden="true"
        className="shrink-0"
      />
      <span className="truncate">
        {search.applicationId ? t('notes.back.scoped') : t('notes.title')}
      </span>
    </Link>
  );
}

export function NotePage() {
  const { noteId } = Route.useParams();
  const editorData = useRichTextEditor();

  const { note, setNote, isLoading } = useNoteData(noteId, !!editorData.editor);
  const { t } = useTranslation(['app', 'common']);
  const { intlLocale } = useLocale();
  // Changed by Tali, while its conversation is open: the text it wrote in.
  const tali = useTaliChangedMark('note', noteId, 'inset');

  const { toggleFavorite } = useNoteFavorite();
  const search = Route.useSearch();
  const { navigateToNotesList } = useNoteNavigation(search);

  const { query: share } = useNoteShare(noteId);
  const [isShareOpen, setIsShareOpen] = useState(false);

  const {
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

  // Same for the bubble: the focus was on the colour that closed the picker.
  const bubbleRef = useRef<HTMLButtonElement>(null);
  const wasPickingColor = useRef(false);
  useEffect(() => {
    if (
      wasPickingColor.current &&
      !showColorPicker &&
      (!document.activeElement || document.activeElement === document.body)
    ) {
      bubbleRef.current?.focus();
    }
    wasPickingColor.current = showColorPicker;
  }, [showColorPicker]);

  const { saveStatus, savedAt, hasUnsavedChanges, saveNow } = useNoteAutoSave(
    noteId,
    note,
    editorData.editor,
  );
  const isSomethingOpen = isShareOpen || showDeleteModal || showColorPicker;
  const isSomethingOpenRef = useRef(isSomethingOpen);
  isSomethingOpenRef.current = isSomethingOpen;
  const { leave, mustSave, isHeld } = useLeaveNote({
    saveStatus,
    hasUnsavedChanges,
    saveNow,
    isEditingTitle: isEditing,
    isTitleChanged,
    saveTitle: handleTitleSave,
    // The address changes before the next page takes this one's place.
    isStillLeaving: () =>
      !isSomethingOpenRef.current && window.location.pathname.includes(noteId),
    onLeave: navigateToNotesList,
  });

  const pageRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Composing (Japanese, Chinese): Escape cancels the word, not the note.
      // Held down: one press, one answer.
      if (e.key !== 'Escape' || e.isComposing || e.repeat) return;
      const target = e.target as Element;
      // Beside the note (Tali, a dialog), Escape is theirs.
      if (target !== document.body && !pageRef.current?.contains(target)) {
        return;
      }
      // Something opened over the note took it. The editor marks every Escape
      // as taken and does nothing with it.
      if (e.defaultPrevented && !target.closest('.ProseMirror')) return;
      if (isSomethingOpen) return;
      void leave();
    };

    window.addEventListener('keydown', handleKeyDown);

    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isSomethingOpen, leave]);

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

  // Saved before leaving, like Escape: the list would show the previous text.
  const handleBack = (e: MouseEvent) => {
    const opensApart =
      e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0;
    if (opensApart || !mustSave()) return;
    e.preventDefault();
    void leave();
  };
  const back = <BackLink search={search} onClick={handleBack} />;

  if (!note && !isLoading) {
    return (
      <div
        ref={pageRef}
        className="flex w-full flex-col items-start gap-4 px-4 pt-4 sm:px-8 md:px-16 md:pt-8"
      >
        {back}
        <h1 className="text-h4 text-text">
          {t('notes.editor.notFound.title')}
        </h1>
        <p className="text-body-m text-text-weak">
          {t('notes.editor.notFound.description')}
        </p>
        <Button
          variant="outlined"
          color="neutral"
          onClick={() => window.location.reload()}
        >
          {t('common:actions.retry')}
        </Button>
      </div>
    );
  }

  const { editor } = editorData;
  if (isLoading || !editor || !note) {
    return (
      <div className="flex h-full items-center justify-center">
        <h1 className="sr-only">{t('pageTitles.note')}</h1>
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

  const isShared = !!share.data;
  // The note is read once: what was saved since is newer.
  const updatedAt =
    savedAt && savedAt > note.updated_at ? savedAt : note.updated_at;

  return (
    <div ref={pageRef} className="flex min-h-full w-full min-w-0 flex-col">
      <div className="flex w-full min-w-0 flex-col gap-2 px-4 pt-4 sm:px-8 md:gap-3 md:px-16 md:pt-8">
        <div className="flex min-w-0 items-center justify-between gap-2">
          {back}
          <div className="-mr-2 flex shrink-0 items-center">
            <Button
              variant="text"
              color={isShared ? 'accent' : 'black'}
              className="px-2 sm:px-3"
              title={t('notes.editor.share')}
              aria-haspopup="dialog"
              onClick={() => setIsShareOpen(true)}
            >
              <Icon icon="share" />
              {/* Shared: said in words on a phone too. */}
              <span className={isShared ? undefined : 'max-sm:sr-only'}>
                {isShared
                  ? t('notes.editor.shared')
                  : t('notes.editor.shareLabel')}
              </span>
            </Button>
            <Button
              variant="text"
              color={note.is_favorite ? 'accent' : 'black'}
              className="px-2 sm:px-3"
              title={
                note.is_favorite
                  ? t('notes.favorites.remove')
                  : t('notes.favorites.add')
              }
              onClick={handleToggleFavorite}
            >
              <Icon icon="bookmark" filled={note.is_favorite} />
              <span className="max-sm:sr-only">
                {note.is_favorite
                  ? t('notes.favorites.favorited')
                  : t('notes.favorites.favorite')}
              </span>
            </Button>
            <Button
              variant="text"
              color="error"
              className="px-2 sm:px-3"
              title={t('notes.editor.delete')}
              onClick={() => setShowDeleteModal(true)}
            >
              <Icon icon="delete" />
              <span className="max-sm:sr-only">
                {t('common:actions.delete')}
              </span>
            </Button>
          </div>
        </div>
        <div className="flex w-full min-w-0 items-center gap-3 md:gap-4">
          <div className="relative flex shrink-0">
            <button
              ref={bubbleRef}
              type="button"
              onClick={() => setShowColorPicker(!showColorPicker)}
              className="focus-ring cursor-pointer rounded-full transition-opacity hover:opacity-80"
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
            <div className="flex min-w-0 flex-1 items-center gap-2">
              <h1 className="sr-only">{note.title}</h1>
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
                className="text-h4 md:text-h2 text-text-idle border-accent w-full min-w-0 border-b-2 bg-transparent focus:outline-none"
              />
              <Button
                variant="text"
                color="accent"
                className="shrink-0 p-2"
                onClick={handleTitleSave}
                title={t('notes.editor.saveTitle')}
              >
                <Icon icon="check" />
              </Button>
            </div>
          ) : (
            <>
              <h1 className="text-h4 md:text-h2 text-text-idle min-w-0">
                {/* The title opens its field, like the pencil. Its name stays
                    the visible title; the title attribute describes it. */}
                <button
                  ref={titleButtonRef}
                  type="button"
                  onClick={handleTitleEdit}
                  title={t('notes.editor.editTitle')}
                  className="rounded-button hover:bg-surface-hover focus-visible:ring-accent max-w-full cursor-text text-left break-words focus-visible:ring-2 focus-visible:outline-none"
                >
                  {note.title}
                </button>
              </h1>
              <Button
                variant="text"
                color="black"
                className="shrink-0 p-2"
                title={t('notes.editor.editTitle')}
                onClick={handleTitleEdit}
              >
                <Icon icon="pencil" />
              </Button>
            </>
          )}
        </div>
        <div className="text-body-s text-text-weak flex flex-wrap items-center gap-x-3 gap-y-1">
          {/* Typing is saved within a second: until then it is being saved,
              not something to worry about. */}
          <SaveStatus
            status={saveStatus === 'unsaved' ? 'saving' : saveStatus}
          />
          <span>
            {t('notes.editor.lastUpdated', {
              date: new Date(updatedAt).toLocaleString(intlLocale, {
                dateStyle: 'medium',
                timeStyle: 'short',
              }),
            })}
          </span>
        </div>
        {tali.change && <TaliChangedTag kind="note" change={tali.change} />}
      </div>
      {/* One sheet: the page scrolls, the tools stay in reach. On a phone it
          takes the whole width, without the tinted frame. */}
      <div className="mt-3 flex w-full min-w-0 flex-1 flex-col md:mt-6 md:px-16">
        <div className="md:bg-note-card flex min-w-0 flex-1 flex-col md:rounded-t-card md:px-6">
          <div
            className={`${SHEET} border-border md:bg-note-card sticky top-0 z-10 w-full min-w-0 border-y md:rounded-t-card md:border-0 md:pt-4 md:pb-3`}
          >
            {/* With the tools, which stay on screen: Escape works from the
                bottom of a long note too. */}
            {isHeld && (
              <p className="text-body-m text-error px-4 py-2" role="alert">
                {t('notes.editor.leaveUnsaved')}
              </p>
            )}
            <EditorToolbar {...editorData} />
          </div>
          <div
            className={`${SHEET} w-full min-w-0 flex-1 md:rounded-t-button md:p-6 ${tali.className}`}
          >
            <EditorContent editor={editor} />
          </div>
        </div>
      </div>

      {isShareOpen && (
        <NoteShareDialog
          noteId={noteId}
          title={note.title}
          getCopy={() => noteCopy(note.title, editor.getHTML())}
          onClose={() => setIsShareOpen(false)}
        />
      )}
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
