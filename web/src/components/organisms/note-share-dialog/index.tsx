import { Button } from '@/components/atoms/button';
import { Icon } from '@/components/atoms/icon';
import {
  CopyLink,
  CreateLink,
  LinkActions,
  ShareDialog,
  ShareLinkState,
} from '@/components/molecules/share-dialog';
import {
  useIsNoteShareChanging,
  useNoteShare,
} from '@/hooks/notes/useNoteShare';
import { sharedNoteUrl } from '@/services/notes/share';
import { type RichText, copyRichText } from '@/utils/clipboard';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

export interface NoteShareDialogProps {
  noteId: string;
  title: string;
  /** The note as it is on screen, what is not saved yet included. */
  getCopy: () => RichText;
  onClose: () => void;
}

/**
 * A note outside TalkUp: a link anyone can read it on, or a copy to paste
 * (pistes notes-partage, B). Nothing is shared until the link is created, and
 * what it lets people do is said first.
 */
export default function NoteShareDialog({
  noteId,
  title,
  getCopy,
  onClose,
}: NoteShareDialogProps) {
  const { t } = useTranslation('app');
  return (
    <ShareDialog
      title={t('notes.shareDialog.title')}
      isLocked={useIsNoteShareChanging(noteId)}
      onClose={onClose}
    >
      {(onSwitch) => (
        <>
          <LinkSection noteId={noteId} title={title} onSwitch={onSwitch} />
          <CopySection getCopy={getCopy} />
        </>
      )}
    </ShareDialog>
  );
}

function LinkSection({
  noteId,
  title,
  onSwitch,
}: {
  noteId: string;
  title: string;
  onSwitch: () => void;
}) {
  const { t } = useTranslation('app');
  const { query, create, remove } = useNoteShare(noteId);

  return (
    <ShareLinkState
      query={query}
      tokenOf={(share) => share.token}
      onSwitch={onSwitch}
    >
      {(share) => {
        if (!share) {
          return (
            <>
              <div className="flex flex-col gap-2">
                <h3 className="text-body-m text-text font-semibold">
                  {t('notes.shareDialog.linkTitle')}
                </h3>
                <p className="text-body-m text-text-weak">
                  {t('notes.shareDialog.intro')}
                </p>
              </div>
              <CreateLink create={create} onSwitch={onSwitch} />
            </>
          );
        }
        const url = sharedNoteUrl(share.token);
        return (
          <>
            <CopyLink
              key={share.token}
              url={url}
              label={t('notes.shareDialog.linkLabel')}
              help={t('notes.shareDialog.linkHelp')}
            />
            <div className="flex flex-wrap gap-2">
              <SendLink url={url} title={title} />
              <Button asChild variant="outlined" color="neutral">
                <a href={url} target="_blank" rel="noopener noreferrer">
                  {t('notes.shareDialog.open')}
                  <Icon icon="arrow-right-up" size="sm" aria-hidden="true" />
                </a>
              </Button>
            </div>
            <LinkActions
              key={`${share.token}-actions`}
              actions={[
                {
                  id: 'stop',
                  label: t('sharing.stop'),
                  question: t('notes.shareDialog.stopConfirm'),
                  isDanger: true,
                },
              ]}
              onConfirm={() => remove.mutateAsync()}
              onDone={onSwitch}
            />
          </>
        );
      }}
    </ShareLinkState>
  );
}

/** The phone's own way of sending a link, where the browser gives access. */
function SendLink({ url, title }: { url: string; title: string }) {
  const { t } = useTranslation('app');
  if (typeof navigator.share !== 'function') return null;
  return (
    <Button
      variant="outlined"
      color="neutral"
      onClick={() => {
        // Closing that menu rejects too: the link is still there to copy.
        navigator.share({ title, url }).catch(() => undefined);
      }}
    >
      <Icon icon="send" size="sm" aria-hidden="true" />
      {t('notes.shareDialog.send')}
    </Button>
  );
}

function CopySection({ getCopy }: { getCopy: () => RichText }) {
  const { t } = useTranslation('app');
  const [state, setState] = useState<'idle' | 'copied' | 'copyFailed'>('idle');

  const copy = async () => {
    // Emptied first, so that a second copy is announced again.
    setState('idle');
    try {
      await copyRichText(getCopy());
      setState('copied');
    } catch {
      setState('copyFailed');
    }
  };

  return (
    <section className="border-border flex flex-col gap-2 border-t pt-4">
      <h3 className="text-body-m text-text font-semibold">
        {t('notes.shareDialog.copyTitle')}
      </h3>
      <p className="text-body-m text-text-weak" role="status">
        {t(
          state === 'idle'
            ? 'notes.shareDialog.copyIntro'
            : `notes.shareDialog.${state}`,
        )}
      </p>
      <Button
        variant="outlined"
        color="neutral"
        className="self-start"
        onClick={() => void copy()}
      >
        <Icon
          icon={state === 'copied' ? 'check' : 'copy'}
          size="sm"
          aria-hidden="true"
        />
        {t('notes.shareDialog.copy')}
      </Button>
    </section>
  );
}
