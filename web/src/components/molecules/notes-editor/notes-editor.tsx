import { Button } from '@/components/atoms/button';
import { Icon } from '@/components/atoms/icon';
import { SaveStatus } from '@/components/molecules/save-status';
import { useInterviewNotes } from '@/hooks/notes/useInterviewNotes';
import { useTranslation } from 'react-i18next';

interface NotesEditorProps {
  /** The active interview id, or null/undefined when no simulation is running. */
  interviewID?: string | null;
  /** Ties the text typed before the interview exists to this call. */
  draftScope?: string;
}

/**
 * Notes taken during a simulation, in the room's side panel.
 * Persists one note per interview via useInterviewNotes. Text typed before
 * the interview exists is kept and saved once it starts.
 */
const NotesEditor = ({ interviewID, draftScope }: NotesEditorProps) => {
  const { t } = useTranslation('app');
  const { content, setContent, saveStatus, saveNow, isLoaded } =
    useInterviewNotes(interviewID ?? null, draftScope);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <textarea
        aria-label={t('notes.floating.title')}
        className="text-body-m text-text placeholder:text-text-weakest focus-ring min-h-0 flex-1 resize-none bg-transparent p-4 focus-visible:ring-inset"
        placeholder={t('notes.floating.placeholder')}
        value={content}
        onChange={(event) => setContent(event.target.value)}
      />
      <div className="border-border flex items-center justify-between gap-2 border-t p-3">
        {saveStatus === 'pending' ? (
          <p className="text-text-weaker text-body-s flex items-center gap-2">
            <Icon icon="clock" className="h-4 w-4" aria-hidden="true" />
            <span>{t('notes.floating.pending')}</span>
          </p>
        ) : saveStatus === 'loadFailed' ? (
          <p className="text-error text-body-s flex items-center gap-2">
            <Icon
              icon="error"
              className="h-4 w-4 shrink-0"
              aria-hidden="true"
            />
            <span>{t('notes.floating.loadFailed')}</span>
          </p>
        ) : (
          <SaveStatus status={saveStatus} />
        )}
        <div className="ml-auto flex gap-2">
          <Button
            variant="text"
            color="error"
            size="sm"
            squared
            onClick={() => setContent('')}
            aria-label={t('notes.floating.clear')}
            title={t('notes.floating.clear')}
          >
            <Icon icon="delete" size="sm" aria-hidden="true" />
          </Button>
          <Button
            variant="outlined"
            color="neutral"
            size="sm"
            // Nothing can be saved before the interview's note is loaded;
            // after a failed lookup, Save looks it up again.
            disabled={
              saveStatus === 'pending' ||
              (!isLoaded && saveStatus !== 'loadFailed')
            }
            onClick={() => void saveNow()}
          >
            <Icon icon="check" size="sm" aria-hidden="true" />
            {t('notes.floating.save')}
          </Button>
        </div>
      </div>
    </div>
  );
};

export default NotesEditor;
