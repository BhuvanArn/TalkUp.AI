import { API_ROUTES } from '../api';
import axiosInstance from '../axiosInstance';
import type {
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
