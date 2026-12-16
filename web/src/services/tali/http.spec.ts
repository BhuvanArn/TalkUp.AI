import { beforeEach, describe, expect, it, vi } from 'vitest';

import { deleteTaliAttachment, uploadTaliAttachment } from './http';

const postMock = vi.hoisted(() => vi.fn());
const deleteMock = vi.hoisted(() => vi.fn());

vi.mock('@/services/axiosInstance', () => ({
  default: { post: postMock, delete: deleteMock },
}));

describe('Tali files over HTTP', () => {
  beforeEach(() => vi.clearAllMocks());

  it('uploads one file in the field `files`, and follows the upload alone', async () => {
    const item = { fileName: 'a.pdf', status: 'ready' };
    postMock.mockResolvedValue({ data: { items: [item] } });
    const onProgress = vi.fn();
    const signal = new AbortController().signal;
    const file = new File(['x'], 'a.pdf', { type: 'application/pdf' });

    await expect(
      uploadTaliAttachment(file, { signal, onProgress }),
    ).resolves.toBe(item);

    const [url, body, config] = postMock.mock.calls[0];
    expect(url).toMatch(/\/tali\/attachments$/);
    expect((body as FormData).get('files')).toBe(file);
    expect(config).toMatchObject({
      signal,
      timeout: 0,
      // JSON would flatten the FormData and drop the file.
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    config.onUploadProgress({ loaded: 50, total: 100 });
    config.onUploadProgress({ loaded: 120, total: 100 });
    config.onUploadProgress({ loaded: 10 });
    expect(onProgress.mock.calls).toEqual([[0.5], [1]]);
  });

  it('fails when the server answers no row', async () => {
    postMock.mockResolvedValue({ data: { items: [] } });
    await expect(
      uploadTaliAttachment(new File(['x'], 'a.pdf')),
    ).rejects.toThrow('Tali answered no file');
  });

  it('deletes a file by its id', async () => {
    deleteMock.mockResolvedValue({});
    await deleteTaliAttachment('f/1');
    expect(deleteMock.mock.calls[0][0]).toMatch(/\/tali\/attachments\/f%2F1$/);
  });
});
