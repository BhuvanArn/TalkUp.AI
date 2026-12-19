import type { ParseKeys } from 'i18next';

import type { TaliErrorCode } from './types';

/** The text of each stream error, by the server's code (§6.1). */
const ERROR_KEYS: Partial<Record<TaliErrorCode, ParseKeys<'app'>>> = {
  'tali.busy': 'chat.errors.busy',
  'tali.quota_exceeded': 'chat.errors.quota',
  'tali.rate_limited': 'chat.errors.rateLimited',
  'tali.provider_busy': 'chat.errors.providerBusy',
  'tali.unavailable': 'chat.errors.unavailable',
  'tali.upstream_error': 'chat.errors.upstream',
  'tali.timeout': 'chat.errors.timeout',
  'tali.conversation_deleted': 'chat.errors.deleted',
  'tali.shutdown': 'chat.errors.shutdown',
  'tali.truncated': 'chat.errors.truncated',
  'tali.not_found': 'chat.errors.notFound',
  'tali.nothing_to_regenerate': 'chat.errors.nothingToRegenerate',
  'tali.attachment_not_found': 'chat.errors.attachmentGone',
  'tali.has_actions': 'chat.errors.hasActions',
};

/**
 * The i18n key of an error, generic when the code is unknown or absent.
 * `notFound` says the question is back in the field: not after Réessayer,
 * which puts nothing there.
 */
export const taliErrorKey = (
  code?: TaliErrorCode,
  action?: 'messages' | 'regenerate',
): ParseKeys<'app'> =>
  code === 'tali.not_found' && action === 'regenerate'
    ? 'chat.errors.gone'
    : (code && ERROR_KEYS[code]) || 'chat.error';
