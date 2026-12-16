import { describe, expect, it } from 'vitest';

import { taliErrorKey } from './errors';

describe('taliErrorKey', () => {
  it('maps an answer cut at its length cap to its own text', () => {
    expect(taliErrorKey('tali.truncated')).toBe('chat.errors.truncated');
  });

  it("tells the provider's limit apart from the user's own", () => {
    expect(taliErrorKey('tali.provider_busy')).toBe('chat.errors.providerBusy');
    expect(taliErrorKey('tali.rate_limited')).toBe('chat.errors.rateLimited');
  });

  it('falls back to the generic error without a code', () => {
    expect(taliErrorKey()).toBe('chat.error');
  });

  it('says the conversation is gone only after Try again', () => {
    expect(taliErrorKey('tali.not_found', 'regenerate')).toBe(
      'chat.errors.gone',
    );
    expect(taliErrorKey('tali.not_found', 'messages')).toBe(
      'chat.errors.notFound',
    );
  });

  it('says a file is gone, not the conversation', () => {
    expect(taliErrorKey('tali.attachment_not_found', 'messages')).toBe(
      'chat.errors.attachmentGone',
    );
  });
});
