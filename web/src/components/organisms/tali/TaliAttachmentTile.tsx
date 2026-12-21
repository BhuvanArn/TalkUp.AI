import { Icon } from '@/components/atoms/icon';
import { IconAction } from '@/components/atoms/icon-action';
import { useLocale } from '@/hooks/i18n/useLocale';
import type { TaliPendingFile } from '@/hooks/tali/useTaliAttachments';
import {
  taliAttachmentMeta,
  taliFileErrorText,
} from '@/services/tali/attachments';
import type { TaliAttachment } from '@/services/tali/types';
import { useTranslation } from 'react-i18next';

/**
 * TaliAttachmentTile
 *
 * A file joined to a question (piste A of `tali-pieces-jointes`): its icon,
 * its name cut with an ellipsis (whole on hover), and one line that says its
 * state in words: the upload with its share and a 3 px bar, the reading, what
 * was read, or the error in red in its place. In the field card it can be
 * removed; above a question sent it cannot.
 */
export interface TaliAttachmentTileProps {
  fileName: string;
  kind: 'pdf' | 'image';
  /** `busy`: uploading or being read, with a ring in place of its icon */
  state: 'busy' | 'ready' | 'error';
  /** The line under the name */
  meta: string;
  /** Share of the upload, from 0 to 1, while it uploads: shows the bar */
  progress?: number;
  /** Removes the file; without it (a question sent), no × */
  onRemove?: () => void;
  /** A question sent: the tile sits on the panel's colour */
  sent?: boolean;
}

export const TaliAttachmentTile = ({
  fileName,
  kind,
  state,
  meta,
  progress,
  onRemove,
  sent = false,
}: TaliAttachmentTileProps) => {
  const { t } = useTranslation('app');
  const error = state === 'error';
  return (
    <div
      title={fileName}
      className={`relative flex min-h-13 min-w-0 items-center gap-2.5 rounded-button border py-1.5 pr-0.5 pl-1.5 max-sm:min-h-14 ${
        error ? 'border-error' : 'border-border'
      } ${sent ? 'bg-surface-sidebar' : 'bg-background'} ${onRemove ? '' : 'pr-2.5'}`}
    >
      <span
        aria-hidden="true"
        className={`inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md ${
          error ? 'bg-error-weaker text-error' : 'bg-surface-raised text-icon'
        }`}
      >
        {state === 'busy' ? (
          <span className="h-4.5 w-4.5 animate-spin rounded-full border-2 border-surface-raised-hover border-t-accent motion-reduce:animate-none" />
        ) : (
          <Icon
            icon={error ? 'warning' : kind === 'image' ? 'image' : 'file-pdf'}
            size="sm"
            color="inherit"
            className="h-4.5 w-4.5"
          />
        )}
      </span>
      <span className="flex min-w-0 flex-1 flex-col leading-tight">
        <span className="truncate text-body-s font-medium text-text">
          {fileName}
        </span>
        <span
          className={`text-body-s ${error ? 'text-error' : 'text-text-weaker'}`}
        >
          {meta}
        </span>
      </span>
      {progress !== undefined && (
        <span
          aria-hidden="true"
          className="absolute inset-x-2 bottom-1 h-0.75 overflow-hidden rounded-full bg-surface-raised"
        >
          <span
            className="block h-full bg-accent transition-[width] motion-reduce:transition-none"
            style={{ width: `${Math.round(progress * 100)}%` }}
          />
        </span>
      )}
      {onRemove && (
        <IconAction
          icon="times"
          size="xs"
          color="text-weakest"
          onClick={onRemove}
          ariaLabel={t('chat.attach.remove', { name: fileName })}
          className="h-7 w-7 shrink-0 hover:bg-surface-raised-hover max-sm:h-10 max-sm:w-10"
        />
      )}
    </div>
  );
};

/** A size in megabytes, in the user's language (« 14 Mo », “14 MB”). */
const megabytes = (bytes: number, intlLocale: string) =>
  new Intl.NumberFormat(intlLocale, {
    style: 'unit',
    unit: 'megabyte',
    maximumFractionDigits: 1,
  }).format(bytes / (1024 * 1024));

/**
 * TaliPendingTiles
 *
 * The files of the message being written, one tile per line at the top of
 * the field card. A line under them says when files past three were left
 * out. A hidden status reads out each file's state once as it changes (not
 * the upload's share, which would chatter).
 */
export const TaliPendingTiles = ({
  files,
  ignored,
  onRemove,
}: {
  files: TaliPendingFile[];
  /** Files left out of the last pick, past three */
  ignored: number;
  onRemove: (key: string) => void;
}) => {
  const { t } = useTranslation('app');
  const { intlLocale } = useLocale();
  if (!files.length && !ignored) return null;

  const percent = new Intl.NumberFormat(intlLocale, {
    style: 'percent',
    maximumFractionDigits: 0,
  });
  const reading = (f: TaliPendingFile) =>
    t(f.kind === 'image' ? 'chat.attach.describing' : 'chat.attach.reading');
  const metaOf = (f: TaliPendingFile): string => {
    if (f.state === 'uploading') {
      return t('chat.attach.uploading', {
        percent: percent.format(f.progress),
      });
    }
    if (f.state === 'reading') return reading(f);
    if (f.state === 'error' || !f.attachment) {
      return taliFileErrorText(
        f.error ?? 'upload',
        t,
        megabytes(f.size, intlLocale),
      );
    }
    return taliAttachmentMeta(f.attachment, t);
  };
  // What is read out: the state without the share.
  const said = files
    .map((f) =>
      t('chat.attach.status', {
        name: f.fileName,
        state: f.state === 'uploading' ? t('chat.attach.sending') : metaOf(f),
      }),
    )
    .join(' ');

  return (
    <div className="flex flex-col gap-2">
      {files.length > 0 && (
        <ul aria-label={t('chat.attach.list')} className="flex flex-col gap-2">
          {files.map((f) => (
            <li key={f.key} className="min-w-0">
              <TaliAttachmentTile
                fileName={f.fileName}
                kind={f.kind}
                state={
                  f.state === 'ready'
                    ? 'ready'
                    : f.state === 'error'
                      ? 'error'
                      : 'busy'
                }
                meta={metaOf(f)}
                progress={f.state === 'uploading' ? f.progress : undefined}
                onRemove={() => onRemove(f.key)}
              />
            </li>
          ))}
        </ul>
      )}
      {ignored > 0 && (
        <p className="flex gap-1.5 text-body-s text-text-weak">
          <Icon
            icon="info"
            size="xs"
            color="inherit"
            className="mt-0.5 shrink-0"
          />
          <span>{t('chat.attach.ignored', { count: ignored })}</span>
        </p>
      )}
      <p role="status" className="sr-only">
        {said}
      </p>
    </div>
  );
};

/**
 * TaliSentTiles
 *
 * The files of a question sent, above its bubble, on the right: what was
 * read of each, without ×.
 */
export const TaliSentTiles = ({
  attachments,
}: {
  attachments: TaliAttachment[];
}) => {
  const { t } = useTranslation('app');
  return (
    <ul
      aria-label={t('chat.attach.sentList')}
      className="flex w-full flex-wrap justify-end gap-2"
    >
      {attachments.map((a) => (
        <li key={a.attachmentId} className="w-55 max-w-full min-w-0">
          <TaliAttachmentTile
            fileName={a.fileName}
            kind={a.kind}
            state="ready"
            meta={taliAttachmentMeta(a, t)}
            sent
          />
        </li>
      ))}
    </ul>
  );
};
