import { refreshTaliTarget } from '@/hooks/tali/useTaliActions';
import { withTaliAction } from '@/services/tali/actions';
import { TALI_KEYS } from '@/services/tali/hooks';
import { createTaliConversation } from '@/services/tali/http';
import {
  TaliHttpError,
  type TaliStreamRequest,
  streamTali,
} from '@/services/tali/stream';
import type {
  TaliAttachment,
  TaliContextItem,
  TaliConversation,
  TaliErrorCode,
  TaliMessage,
  TaliStreamEvent,
} from '@/services/tali/types';
import useTaliStore from '@/stores/useTaliStore';
import { useQueryClient } from '@tanstack/react-query';
import { isAxiosError } from 'axios';
import { useCallback, useEffect, useRef, useState } from 'react';

/** A request Tali refused before answering: nothing was saved. */
export interface TaliNotice {
  /** The server's code; absent for a generic failure (network, 400, 500). */
  code?: TaliErrorCode;
  /** What was refused: a question (back in the field) or Réessayer */
  action?: TaliStreamRequest['action'];
}

interface Options {
  /** An element of « Tali lit » the server could not read (deleted, not owned). */
  onContextSkipped?: (item: TaliContextItem) => void;
}

const isAbort = (error: unknown) =>
  error instanceof DOMException && error.name === 'AbortError';

const codeOf = (error: unknown): TaliErrorCode | undefined => {
  if (error instanceof TaliHttpError) return error.code;
  if (isAxiosError(error)) {
    const code = (error.response?.data as { code?: unknown } | undefined)?.code;
    return typeof code === 'string' && code.startsWith('tali.')
      ? (code as TaliErrorCode)
      : undefined;
  }
  return undefined;
};

const nowIso = () => new Date().toISOString();

let localId = 0;
const nextLocalId = (role: string) => `local-${role}-${(localId += 1)}`;

/**
 * A message shown before the server gave it an id: stopped or failed before
 * the stream started, it may never have reached the server.
 */
export const isLocalTaliMessage = (message: TaliMessage) =>
  message.messageId.startsWith('local-');

/**
 * Tali's answer stream (docs/architecture/tali-agent.md §12): sends a message
 * or asks again, and writes each event into the conversation's query cache as
 * it arrives, so the panel renders the cache and nothing else.
 *
 * - The first message of a new conversation creates it on the server.
 * - Stop aborts the request; the server keeps what was written, as `stopped`.
 * - A refusal before the stream (busy, quota, rate limit…) removes the
 *   messages it had added and returns `false`, with a `notice` to show: the
 *   caller puts the question back in the field.
 */
export const useTaliStream = ({ onContextSkipped }: Options = {}) => {
  const queryClient = useQueryClient();
  const conversationId = useTaliStore((s) => s.conversationId);
  const setConversationId = useTaliStore((s) => s.setConversationId);
  // The conversation Tali is answering in, while it answers. It goes on when
  // the user opens another conversation or the welcome; sending stays blocked
  // everywhere until it ends. '' while a new conversation is being created.
  const [streamingId, setStreamingId] = useState<string | null>(null);
  const [notice, setNoticeState] = useState<TaliNotice | null>(null);
  // The same, read at once by the caller of a refused `send`, before render.
  const noticeRef = useRef<TaliNotice | null>(null);
  const setNotice = useCallback((next: TaliNotice | null) => {
    noticeRef.current = next;
    setNoticeState(next);
  }, []);
  const abortRef = useRef<AbortController | null>(null);
  // Synchronous guard: two clicks in one frame must not open two streams.
  const busyRef = useRef(false);
  const skippedRef = useRef(onContextSkipped);
  skippedRef.current = onContextSkipped;

  // The panel leaves the page (signed out, public page): stop listening.
  useEffect(() => () => abortRef.current?.abort(), []);

  const patch = useCallback(
    (id: string, fn: (c: TaliConversation) => TaliConversation) => {
      queryClient.setQueryData<TaliConversation>(
        TALI_KEYS.conversation(id),
        (c) => (c ? fn(c) : c),
      );
    },
    [queryClient],
  );

  const patchMessage = useCallback(
    (id: string, messageId: string, fn: (m: TaliMessage) => TaliMessage) =>
      patch(id, (c) => ({
        ...c,
        messages: c.messages.map((m) =>
          m.messageId === messageId ? fn(m) : m,
        ),
      })),
    [patch],
  );

  /**
   * Runs one stream into the answer `answerId`. Returns `false` when the
   * server refused before streaming.
   */
  const run = useCallback(
    async (
      id: string,
      request: Pick<TaliStreamRequest, 'action' | 'body'>,
      ids: { user?: string; answer: string },
    ): Promise<boolean> => {
      const controller = new AbortController();
      abortRef.current = controller;
      let answerId = ids.answer;
      let userId = ids.user;
      let ended = false;
      // Each read's `tool` message, by the call that made it.
      const reads = new Map<string, string>();

      const apply = (event: TaliStreamEvent) => {
        switch (event.type) {
          case 'message.start': {
            const { userMessageId, assistantMessageId } = event.data;
            patch(id, (c) => ({
              ...c,
              messages: c.messages.map((m) =>
                m.messageId === answerId
                  ? { ...m, messageId: assistantMessageId, localKey: answerId }
                  : userId && userMessageId && m.messageId === userId
                    ? { ...m, messageId: userMessageId, localKey: userId }
                    : m,
              ),
            }));
            answerId = assistantMessageId;
            if (userMessageId) userId = userMessageId;
            break;
          }
          case 'text.delta':
            // The text that follows a read ends its status line.
            patchMessage(id, answerId, (m) => ({
              ...m,
              content: m.content + event.data.text,
              reading: undefined,
            }));
            break;
          case 'tool.start': {
            // A read, saved by the server as a `tool` message after the
            // answer: the cache keeps the same order, so the answer names it
            // the same way before and after a reload.
            const { callId, tool, labelKey, labelParams } = event.data;
            const read: TaliMessage = {
              messageId: nextLocalId('tool'),
              role: 'tool',
              content: '',
              status: 'complete',
              createdAt: nowIso(),
              tool,
              labelKey,
              ...(labelParams ? { labelParams } : {}),
            };
            reads.set(callId, read.messageId);
            patch(id, (c) => ({
              ...c,
              messages: [
                ...c.messages.map((m) =>
                  m.messageId === answerId
                    ? { ...m, reading: { labelKey, labelParams } }
                    : m,
                ),
                read,
              ],
            }));
            break;
          }
          case 'tool.end': {
            const readId = reads.get(event.data.callId);
            const { ok } = event.data;
            if (readId) {
              patchMessage(id, readId, (m) => ({
                ...m,
                ok,
                status: ok ? 'complete' : 'error',
              }));
            }
            break;
          }
          case 'action': {
            // A change Tali made or proposed: its receipt goes under the
            // answer, and what it changed is read again.
            const { action } = event.data;
            patch(id, (c) =>
              withTaliAction(c, { ...action, messageId: answerId }),
            );
            if (action.status === 'done') {
              refreshTaliTarget(queryClient, action);
            }
            break;
          }
          case 'context.skipped':
            skippedRef.current?.(event.data);
            break;
          case 'message.end':
            ended = true;
            patchMessage(id, answerId, (m) => ({
              ...m,
              status: event.data.status,
            }));
            break;
          case 'error':
            ended = true;
            patchMessage(id, answerId, (m) => ({
              ...m,
              status: 'error',
              errorCode: event.data.code,
            }));
            break;
          default:
            break;
        }
      };

      try {
        for await (const event of streamTali({
          ...request,
          conversationId: id,
          signal: controller.signal,
        })) {
          apply(event);
        }
        // The connection closed without a last event (network, proxy).
        if (!ended) {
          patchMessage(id, answerId, (m) => ({ ...m, status: 'error' }));
        }
        return true;
      } catch (error) {
        // Once the last event arrived, its status stands: Stop or a dropped
        // connection in the moment before the stream closes changes nothing.
        if (isAbort(error)) {
          if (!ended) {
            patchMessage(id, answerId, (m) => ({ ...m, status: 'stopped' }));
          }
          return true;
        }
        if (error instanceof TaliHttpError) {
          setNotice({ code: error.code, action: request.action });
          // A conversation deleted elsewhere, or purged: start a new one.
          if (error.code === 'tali.not_found') {
            queryClient.removeQueries({
              queryKey: TALI_KEYS.conversation(id),
            });
            if (useTaliStore.getState().conversationId === id) {
              setConversationId(null);
            }
          }
          return false;
        }
        // The stream broke after it started (network): keep what arrived.
        if (!ended) {
          patchMessage(id, answerId, (m) => ({ ...m, status: 'error' }));
        }
        return true;
      } finally {
        abortRef.current = null;
        queryClient.invalidateQueries({ queryKey: TALI_KEYS.conversations });
      }
    },
    [patch, patchMessage, queryClient, setConversationId, setNotice],
  );

  const send = useCallback(
    async (
      text: string,
      context: TaliContextItem[],
      attachments: TaliAttachment[] = [],
    ): Promise<boolean> => {
      if (busyRef.current) return false;
      busyRef.current = true;
      setStreamingId(conversationId ?? '');
      setNotice(null);
      try {
        let id = conversationId;
        const created = !id;
        if (!id) {
          try {
            id = (await createTaliConversation()).conversationId;
          } catch (error) {
            setNotice({ code: codeOf(error) });
            return false;
          }
          queryClient.setQueryData<TaliConversation>(
            TALI_KEYS.conversation(id),
            {
              conversationId: id,
              title: null,
              lastActivityAt: nowIso(),
              messages: [],
            },
          );
          setConversationId(id);
          setStreamingId(id);
        }

        const now = nowIso();
        const user: TaliMessage = {
          messageId: nextLocalId('user'),
          role: 'user',
          content: text,
          status: 'complete',
          createdAt: now,
          ...(context.length ? { context } : {}),
          ...(attachments.length ? { attachments } : {}),
        };
        const answer: TaliMessage = {
          messageId: nextLocalId('assistant'),
          role: 'assistant',
          content: '',
          status: 'streaming',
          createdAt: now,
        };
        // Snapshot to restore if the server refuses before answering.
        const before = queryClient.getQueryData<TaliConversation>(
          TALI_KEYS.conversation(id),
        );
        patch(id, (c) => ({ ...c, messages: [...c.messages, user, answer] }));

        const ok = await run(
          id,
          {
            action: 'messages',
            body: {
              message: text,
              ...(context.length ? { context } : {}),
              ...(attachments.length
                ? { attachmentIds: attachments.map((a) => a.attachmentId) }
                : {}),
            },
          },
          { user: user.messageId, answer: answer.messageId },
        );
        if (!ok && created) {
          // The conversation this message created stays empty (the server
          // purges it within 24 h): back to the welcome, as before sending.
          queryClient.removeQueries({ queryKey: TALI_KEYS.conversation(id) });
          if (useTaliStore.getState().conversationId === id) {
            setConversationId(null);
          }
        } else if (
          !ok &&
          before &&
          queryClient.getQueryData(TALI_KEYS.conversation(id))
        ) {
          queryClient.setQueryData(TALI_KEYS.conversation(id), before);
        }
        return ok;
      } finally {
        busyRef.current = false;
        setStreamingId(null);
      }
    },
    [conversationId, patch, queryClient, run, setConversationId, setNotice],
  );

  /** Réessayer: answers the last question again, replacing what followed it. */
  const regenerate = useCallback(async () => {
    const id = conversationId;
    if (!id || busyRef.current) return;
    const before = queryClient.getQueryData<TaliConversation>(
      TALI_KEYS.conversation(id),
    );
    if (!before) return;
    busyRef.current = true;
    setStreamingId(id);
    setNotice(null);
    try {
      const lastUser = before.messages.map((m) => m.role).lastIndexOf('user');
      if (lastUser === -1) return;
      const answer: TaliMessage = {
        messageId: nextLocalId('assistant'),
        role: 'assistant',
        content: '',
        status: 'streaming',
        createdAt: nowIso(),
      };
      patch(id, (c) => ({
        ...c,
        messages: [...c.messages.slice(0, lastUser + 1), answer],
      }));
      const ok = await run(
        id,
        { action: 'regenerate' },
        { answer: answer.messageId },
      );
      // Restored unless the conversation is gone (removed on `not_found`).
      if (!ok && queryClient.getQueryData(TALI_KEYS.conversation(id))) {
        queryClient.setQueryData(TALI_KEYS.conversation(id), before);
      }
    } finally {
      busyRef.current = false;
      setStreamingId(null);
    }
  }, [conversationId, patch, queryClient, run, setNotice]);

  const stop = useCallback(() => abortRef.current?.abort(), []);
  const dismissNotice = useCallback(() => setNotice(null), [setNotice]);
  /** Why the last `send` was refused, readable as soon as it returns. */
  const lastNotice = useCallback(() => noticeRef.current, []);

  return {
    isStreaming: streamingId !== null,
    streamingId,
    notice,
    dismissNotice,
    lastNotice,
    send,
    regenerate,
    stop,
  };
};
