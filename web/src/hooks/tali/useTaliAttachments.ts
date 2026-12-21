import {
  TALI_ATTACHMENTS_MAX,
  type TaliPendingError,
  checkTaliFile,
  taliFileError,
  taliFileKind,
} from '@/services/tali/attachments';
import {
  deleteTaliAttachment,
  uploadTaliAttachment,
} from '@/services/tali/http';
import type { TaliAttachment } from '@/services/tali/types';
import { isAxiosError } from 'axios';
import { useCallback, useEffect, useRef, useState } from 'react';

/** A file of the message being written: its tile. */
export interface TaliPendingFile {
  key: string;
  fileName: string;
  kind: TaliAttachment['kind'];
  /** Size of the file, in bytes */
  size: number;
  /**
   * `uploading` (with `progress`), then `reading` while the server reads it,
   * then `ready` (with `attachment`) or `error` (with `error`).
   */
  state: 'uploading' | 'reading' | 'ready' | 'error';
  /** Share of the upload done, from 0 to 1 */
  progress: number;
  attachment?: TaliAttachment;
  error?: TaliPendingError;
}

let localId = 0;
const nextKey = () => `file-${(localId += 1)}`;

const isAbort = (error: unknown) =>
  (isAxiosError(error) && error.code === 'ERR_CANCELED') ||
  (error instanceof DOMException && error.name === 'AbortError');

/** Why an upload failed, from the server's answer. */
const errorOf = (error: unknown): TaliPendingError => {
  if (!isAxiosError(error)) return 'upload';
  if (error.response?.status === 429) return 'rate_limited';
  const code = (error.response?.data as { code?: unknown } | undefined)?.code;
  return taliFileError(code) ?? 'upload';
};

/**
 * The files of the message being written (lot 5): each one is uploaded as
 * soon as it is picked, one request per file, and read by the server before
 * the message is sent. A file refused before its upload (format, size) is a
 * tile in error at once. Three files at most count: those in error do not,
 * and are not sent.
 *
 * `take` hands the files ready to the message and empties the tiles;
 * `restore` puts them back when the server refused the message.
 */
export const useTaliAttachments = () => {
  const [files, setFiles] = useState<TaliPendingFile[]>([]);
  // Files over the limit, left out of the last pick.
  const [ignored, setIgnored] = useState(0);
  const uploads = useRef(new Map<string, AbortController>());

  // The panel leaves the page: the uploads stop.
  useEffect(() => {
    const running = uploads.current;
    return () => running.forEach((c) => c.abort());
  }, []);

  const patch = useCallback(
    (key: string, fn: (f: TaliPendingFile) => TaliPendingFile) =>
      setFiles((list) => list.map((f) => (f.key === key ? fn(f) : f))),
    [],
  );

  const upload = useCallback(
    async (key: string, file: File) => {
      const controller = new AbortController();
      uploads.current.set(key, controller);
      try {
        const item = await uploadTaliAttachment(file, {
          signal: controller.signal,
          onProgress: (part) =>
            patch(key, (f) =>
              f.state === 'uploading'
                ? {
                    ...f,
                    progress: part,
                    // Sent: the server reads it now.
                    state: part >= 1 ? 'reading' : 'uploading',
                  }
                : f,
            ),
        });
        patch(key, (f) =>
          item.status === 'ready' && item.attachment
            ? { ...f, state: 'ready', progress: 1, attachment: item.attachment }
            : {
                ...f,
                state: 'error',
                error: taliFileError(item.errorCode) ?? 'file.unreadable',
              },
        );
      } catch (error) {
        if (isAbort(error)) return;
        patch(key, (f) => ({ ...f, state: 'error', error: errorOf(error) }));
      } finally {
        uploads.current.delete(key);
      }
    },
    [patch],
  );

  /** Adds the files picked, dropped or pasted, up to the limit. */
  const add = useCallback(
    (picked: File[]) => {
      if (!picked.length) return;
      const room = Math.max(
        0,
        TALI_ATTACHMENTS_MAX - files.filter((f) => f.state !== 'error').length,
      );
      const taken: { file: File; tile: TaliPendingFile }[] = [];
      let left = room;
      let over = 0;
      for (const file of picked) {
        const refused = checkTaliFile(file);
        // A refused file says why, without taking a place.
        if (!refused && left === 0) {
          over += 1;
          continue;
        }
        if (!refused) left -= 1;
        taken.push({
          file,
          tile: {
            key: nextKey(),
            fileName: file.name,
            kind: taliFileKind(file) ?? 'pdf',
            size: file.size,
            state: refused ? 'error' : 'uploading',
            progress: 0,
            ...(refused ? { error: refused } : {}),
          },
        });
      }
      setIgnored(over);
      setFiles((list) => [...list, ...taken.map((x) => x.tile)]);
      for (const { file, tile } of taken) {
        if (tile.state === 'uploading') void upload(tile.key, file);
      }
    },
    [files, upload],
  );

  /**
   * Removes a tile: stops its upload, or deletes the file read. A file still
   * being read only stops being awaited: the server finishes it, and the
   * purge deletes it 24 h later, never sent.
   */
  const remove = useCallback(
    (key: string) => {
      uploads.current.get(key)?.abort();
      const file = files.find((f) => f.key === key);
      if (file?.attachment) {
        deleteTaliAttachment(file.attachment.attachmentId).catch(() => {
          // Never sent, the server deletes it within 24 h anyway.
        });
      }
      setIgnored(0);
      setFiles((list) => list.filter((f) => f.key !== key));
    },
    [files],
  );

  /** The files ready, for the message sent; every tile goes. */
  const take = useCallback((): TaliPendingFile[] => {
    const all = files;
    setFiles([]);
    setIgnored(0);
    return all;
  }, [files]);

  /**
   * Puts back the tiles of a message the server refused. `gone`: a file was
   * no longer on the server (history cleared, or kept past 24 hours) and the
   * answer does not say which, so every file read turns into an error to
   * remove, rather than a ready tile that would be refused again.
   */
  const restore = useCallback(
    (back: TaliPendingFile[], gone = false) =>
      setFiles((list) => [
        ...(gone
          ? back.map(
              (f): TaliPendingFile =>
                f.state === 'ready'
                  ? {
                      ...f,
                      state: 'error',
                      error: 'gone',
                      attachment: undefined,
                    }
                  : f,
            )
          : back),
        ...list,
      ]),
    [],
  );

  return {
    files,
    /** Files left out of the last pick: past three */
    ignored,
    /** A file is still uploading or being read: sending waits */
    reading: files.some(
      (f) => f.state === 'uploading' || f.state === 'reading',
    ),
    /** No room for another file */
    full:
      files.filter((f) => f.state !== 'error').length >= TALI_ATTACHMENTS_MAX,
    add,
    remove,
    take,
    restore,
  };
};
