import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  createNoteShare,
  deleteNoteShare,
  getNoteShare,
  getSharedNote,
  sharedNoteUrl,
} from './share';

const api = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
  delete: vi.fn(),
}));
vi.mock('@/services/axiosInstance', () => ({ default: api }));

const TOKEN = 'a'.repeat(43);

describe('note share service (#377)', () => {
  beforeEach(() => vi.clearAllMocks());

  it('reads, creates and removes the link of a note', async () => {
    api.get.mockResolvedValue({ data: { share: null } });
    api.post.mockResolvedValue({ data: { token: TOKEN } });
    api.delete.mockResolvedValue({});

    await expect(getNoteShare('n1')).resolves.toBeNull();
    await expect(createNoteShare('n1')).resolves.toEqual({ token: TOKEN });
    await deleteNoteShare('n1');

    for (const call of [api.get, api.post, api.delete]) {
      expect(call.mock.calls[0][0]).toBe('/v1/api/notes/n1/share');
    }
  });

  it('gives null for a note that is no longer shared', async () => {
    api.get.mockResolvedValue({ status: 404, data: { message: 'x' } });

    await expect(getSharedNote(TOKEN)).resolves.toBeNull();
    expect(api.get.mock.calls[0][0]).toBe(`/v1/api/shared-notes/${TOKEN}`);
    // Only these two are answers: anything else must be an error to retry.
    const { validateStatus } = api.get.mock.calls[0][1];
    expect([200, 404, 429, 500].map(validateStatus)).toEqual([
      true,
      true,
      false,
      false,
    ]);
  });

  it.each(['', 'short', `${TOKEN}/../x`])(
    'asks nothing for the broken link %j',
    async (token) => {
      await expect(getSharedNote(token)).resolves.toBeNull();
      expect(api.get).not.toHaveBeenCalled();
    },
  );

  it('keeps the token after the #, which the browser never sends', () => {
    const url = new URL(sharedNoteUrl(TOKEN));

    expect(url.pathname).toBe('/shared-note');
    expect(url.hash).toBe(`#${TOKEN}`);
    expect(url.search).toBe('');
  });
});
