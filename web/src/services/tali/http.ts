import { API_ROUTES } from '../api';
import axiosInstance from '../axiosInstance';
import type {
  TaliAttachmentUploadItem,
  TaliContextSourcePage,
  TaliConversation,
  TaliConversationCreated,
  TaliConversationPage,
} from './types';

/**
 * Tali's conversations, by axios (docs/architecture/tali-agent.md §6). The
 * answer itself streams through `stream.ts`.
 */

/** Creates an empty conversation; it stays out of the list until its first message. */
export const createTaliConversation =
  async (): Promise<TaliConversationCreated> => {
    const { data } = await axiosInstance.post<TaliConversationCreated>(
      `${API_ROUTES.tali}/conversations`,
    );
    return data;
  };

/** A page of conversations, most recent activity first. */
export const listTaliConversations = async (
  cursor?: string,
): Promise<TaliConversationPage> => {
  const { data } = await axiosInstance.get<TaliConversationPage>(
    `${API_ROUTES.tali}/conversations`,
    { params: cursor ? { cursor } : undefined },
  );
  return data;
};

/** A conversation with its 100 most recent messages. */
export const getTaliConversation = async (
  conversationId: string,
): Promise<TaliConversation> => {
  const { data } = await axiosInstance.get<TaliConversation>(
    `${API_ROUTES.tali}/conversations/${encodeURIComponent(conversationId)}`,
  );
  return data;
};

/** Deletes one conversation; 409 `tali.busy` while it streams. */
export const deleteTaliConversation = async (
  conversationId: string,
): Promise<void> => {
  await axiosInstance.delete(
    `${API_ROUTES.tali}/conversations/${encodeURIComponent(conversationId)}`,
  );
};

/** Deletes every conversation of the user. */
export const deleteTaliHistory = async (): Promise<void> => {
  await axiosInstance.delete(`${API_ROUTES.tali}/history`);
};

/**
 * Uploads one file for Tali to read (§8). The server answers once it has read
 * it, up to 30 s after the upload: `onProgress` follows the upload alone,
 * from 0 to 1.
 */
export const uploadTaliAttachment = async (
  file: File,
  {
    signal,
    onProgress,
  }: { signal?: AbortSignal; onProgress?: (part: number) => void } = {},
): Promise<TaliAttachmentUploadItem> => {
  const body = new FormData();
  body.append('files', file);
  const { data } = await axiosInstance.post<{
    items: TaliAttachmentUploadItem[];
  }>(`${API_ROUTES.tali}/attachments`, body, {
    signal,
    // The instance defaults to JSON, which would flatten the FormData:
    // multipart keeps it, and the browser adds the boundary.
    headers: { 'Content-Type': 'multipart/form-data' },
    // No read timeout: reading a scan or an image can take 30 s.
    timeout: 0,
    onUploadProgress: (e) => {
      if (e.total) onProgress?.(Math.min(1, e.loaded / e.total));
    },
  });
  const [item] = data.items;
  if (!item) throw new Error('Tali answered no file');
  return item;
};

/** Removes a file not sent yet; one already sent stays with its conversation. */
export const deleteTaliAttachment = async (
  attachmentId: string,
): Promise<void> => {
  await axiosInstance.delete(
    `${API_ROUTES.tali}/attachments/${encodeURIComponent(attachmentId)}`,
  );
};

/** A page of what « Ajouter » offers Tali to read (§7.4). */
export const listTaliContextSources = async (
  cursor?: string,
): Promise<TaliContextSourcePage> => {
  const { data } = await axiosInstance.get<TaliContextSourcePage>(
    `${API_ROUTES.tali}/context-sources`,
    { params: cursor ? { cursor } : undefined },
  );
  return data;
};
