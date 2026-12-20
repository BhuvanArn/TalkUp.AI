import type { ParseKeys, TFunction } from 'i18next';

import type { TaliAttachment, TaliFileErrorCode } from './types';

/**
 * The files Tali reads with a message (docs/architecture/tali-agent.md §8,
 * lot 5): the limits the server applies, checked first here so a refused
 * file says why at once, and the words of a file's tile.
 */

/** Files joined to one message, at most. */
export const TALI_ATTACHMENTS_MAX = 3;
/** Size of a file, at most. */
export const TALI_ATTACHMENT_MAX_BYTES = 10 * 1024 * 1024;

const TYPES: Record<string, TaliAttachment['kind']> = {
  'application/pdf': 'pdf',
  'image/png': 'image',
  'image/jpeg': 'image',
  'image/webp': 'image',
};
const EXTENSIONS: Record<string, TaliAttachment['kind']> = {
  pdf: 'pdf',
  png: 'image',
  jpg: 'image',
  jpeg: 'image',
  webp: 'image',
};

/** The file picker's `accept`: extensions, and types for the mobile pickers. */
export const TALI_ATTACHMENT_ACCEPT = [
  ...Object.keys(EXTENSIONS).map((e) => `.${e}`),
  ...Object.keys(TYPES),
].join(',');

/**
 * What a file looks like it is, from its type or its extension; null for a
 * format Tali does not read. The server reads its first bytes and decides.
 */
export const taliFileKind = (file: File): TaliAttachment['kind'] | null =>
  TYPES[file.type] ??
  EXTENSIONS[file.name.split('.').pop()?.toLowerCase() ?? ''] ??
  null;

/** Why a file is refused before its upload, or null. */
export const checkTaliFile = (file: File): TaliFileErrorCode | null => {
  if (!taliFileKind(file)) return 'file.type_unsupported';
  if (file.size > TALI_ATTACHMENT_MAX_BYTES) return 'file.too_large';
  return null;
};

/**
 * Why a tile is in error: the server's code, or what went wrong around it
 * (`upload`: the network or the server failed; `rate_limited`: too many
 * uploads in a minute; `gone`: read, then no longer on the server).
 */
export type TaliPendingError =
  | TaliFileErrorCode
  | 'upload'
  | 'rate_limited'
  | 'gone';

const ERROR_KEYS: Record<TaliPendingError, ParseKeys<'app'>> = {
  'file.too_large': 'chat.attach.error.tooLarge',
  'file.too_many': 'chat.attach.error.tooMany',
  'file.type_unsupported': 'chat.attach.error.type',
  'pdf.too_many_pages': 'chat.attach.error.pages',
  'file.unreadable': 'chat.attach.error.unreadable',
  'image.unreadable': 'chat.attach.error.image',
  'image.too_large': 'chat.attach.error.imageSize',
  upload: 'chat.attach.error.upload',
  rate_limited: 'chat.attach.error.rateLimited',
  gone: 'chat.attach.error.gone',
};

const FILE_CODES = new Set<string>(
  Object.keys(ERROR_KEYS).filter((k) => k.includes('.')),
);

/** A code the server answered, if it is one the web knows. */
export const taliFileError = (code: unknown): TaliFileErrorCode | null =>
  typeof code === 'string' && FILE_CODES.has(code)
    ? (code as TaliFileErrorCode)
    : null;

/** The text of a tile in error; `size` names a file too large. */
export const taliFileErrorText = (
  error: TaliPendingError,
  t: TFunction<'app'>,
  size: string,
): string => t(ERROR_KEYS[error], { size });

/**
 * What a tile says of a file read: its type and pages, and what was read of
 * it when not all of it was.
 */
export const taliAttachmentMeta = (
  a: TaliAttachment,
  t: TFunction<'app'>,
): string => {
  let what: string;
  if (a.kind === 'image') {
    what = t(
      a.readBy === 'vision'
        ? 'chat.attach.meta.imageVision'
        : 'chat.attach.meta.imageOcr',
    );
  } else if (a.pagesRead && a.pages) {
    what = t('chat.attach.meta.scanPartial', {
      read: a.pagesRead,
      count: a.pages,
    });
  } else if (a.readBy === 'ocr') {
    what = t('chat.attach.meta.scan', { count: a.pages ?? 0 });
  } else {
    what = t('chat.attach.meta.pdf', { count: a.pages ?? 0 });
  }
  return a.truncated ? t('chat.attach.meta.partial', { what }) : what;
};
