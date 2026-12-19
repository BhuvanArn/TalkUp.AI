import { getEventById } from '@/services/agenda/http';
import { APPLICATIONS_QUERY_KEY } from '@/services/applications/hooks';
import {
  type TaliActionVerb,
  patchTaliAction,
  runTaliAction,
  withTaliAction,
} from '@/services/tali/actions';
import type { TaliActionError } from '@/services/tali/errors';
import { TALI_KEYS } from '@/services/tali/hooks';
import type {
  TaliAction,
  TaliConversation,
  TaliErrorCode,
} from '@/services/tali/types';
import { useCalendarStore } from '@/stores/useCalendarStore';
import useTaliChangesStore from '@/stores/useTaliChangesStore';
import { type QueryClient, useQueryClient } from '@tanstack/react-query';
import { isAxiosError } from 'axios';
import { useCallback, useRef, useState } from 'react';

/**
 * Reads again what an action changed, wherever the app shows it: the
 * applications (TanStack Query), the notes and the agenda (their own state).
 */
export const refreshTaliTarget = (
  queryClient: QueryClient,
  action: Pick<TaliAction, 'type'>,
) => {
  const [kind] = action.type.split('.');
  if (kind === 'application')
    void queryClient.invalidateQueries({ queryKey: APPLICATIONS_QUERY_KEY });
  if (kind === 'note') {
    useTaliChangesStore.getState().bumpNotes();
    // « Ajouter » lists the notes too.
    void queryClient.invalidateQueries({ queryKey: TALI_KEYS.contextSources });
  }
  if (kind === 'agenda') void useCalendarStore.getState().fetchEvents();
};

const codeOf = (error: unknown): TaliErrorCode | undefined => {
  if (!isAxiosError(error)) return undefined;
  const code = (error.response?.data as { code?: unknown } | undefined)?.code;
  return typeof code === 'string' && code.startsWith('tali.')
    ? (code as TaliErrorCode)
    : undefined;
};

/**
 * Confirm, Cancel, Undo and « Modifier » for the receipts of a conversation
 * (§10). The receipt follows the server's answer; the objects it changed are
 * read again. A refusal is kept per action, for its receipt to say why.
 */
export const useTaliActions = (conversationId: string | null) => {
  const queryClient = useQueryClient();
  const [busy, setBusyState] = useState<string | null>(null);
  // Read at once: a second click before the render must not send twice.
  const busyRef = useRef<string | null>(null);
  const setBusy = useCallback((id: string | null) => {
    busyRef.current = id;
    setBusyState(id);
  }, []);
  const [errors, setErrors] = useState<Record<string, TaliActionError>>({});
  const openModalForTali = useCalendarStore((s) => s.openModalForTali);

  const patch = useCallback(
    (fn: (c: TaliConversation) => TaliConversation) => {
      if (!conversationId) return;
      queryClient.setQueryData<TaliConversation>(
        TALI_KEYS.conversation(conversationId),
        (c) => (c ? fn(c) : c),
      );
    },
    [conversationId, queryClient],
  );

  const setError = useCallback(
    (actionId: string, error: TaliActionError | null) =>
      setErrors((all) => {
        const next = { ...all };
        if (error) next[actionId] = error;
        else delete next[actionId];
        return next;
      }),
    [],
  );

  /** Reads the receipts again, unless an answer is being written into them. */
  const reload = useCallback(() => {
    if (!conversationId) return;
    const key = TALI_KEYS.conversation(conversationId);
    const data = queryClient.getQueryData<TaliConversation>(key);
    if (data?.messages.some((m) => m.status === 'streaming')) return;
    void queryClient.invalidateQueries({ queryKey: key });
  }, [conversationId, queryClient]);

  const run = useCallback(
    async (
      action: TaliAction,
      verb: TaliActionVerb,
      extra: Partial<TaliAction> = {},
    ): Promise<boolean> => {
      if (busyRef.current) return false;
      setBusy(action.actionId);
      setError(action.actionId, null);
      try {
        const next = await runTaliAction(action.actionId, verb);
        patch((c) => withTaliAction(c, next, extra));
        if (next.status === 'done' || next.status === 'undone')
          refreshTaliTarget(queryClient, next);
        return true;
      } catch (error) {
        const code = codeOf(error);
        if (code === 'tali.action_stale') {
          // Changed since by the user: the change stays, and so does Tali's
          // border; Undo is no longer offered.
          patch((c) => patchTaliAction(c, action.actionId, { stale: true }));
        } else if (code === 'tali.action_expired') {
          patch((c) =>
            patchTaliAction(
              c,
              action.actionId,
              action.status === 'pending'
                ? { status: 'expired', expiresAt: null }
                : { expiresAt: new Date().toISOString() },
            ),
          );
        } else {
          setError(action.actionId, code ?? 'generic');
          if (
            code === 'tali.action_conflict' ||
            code === 'tali.action_not_found'
          )
            reload();
        }
        return false;
      } finally {
        setBusy(null);
      }
    },
    [patch, queryClient, reload, setBusy, setError],
  );

  /**
   * « Modifier » on a proposed event: the agenda's own form, filled with what
   * Tali proposes. Saved, the event goes through the agenda and Tali's
   * proposal is cancelled; closed, nothing changes.
   */
  const edit = useCallback(
    async (action: TaliAction) => {
      const p = action.labelParams;
      const start = new Date(String(p.start));
      // The form has no « all day »: a day is offered from 9:00 to 10:00.
      if (p.allDay) start.setHours(9, 0, 0, 0);
      const end =
        !p.allDay && p.end
          ? new Date(String(p.end))
          : new Date(start.getTime() + 60 * 60_000);
      // From Save until the proposal is withdrawn, its receipt is busy: a
      // Confirm in between would add Tali's event next to the user's.
      let handled = false;
      const onSaving = () => setBusy(action.actionId);
      const onSaved = (ok: boolean) => {
        if (handled) return;
        handled = true;
        setBusy(null);
        if (!ok) {
          setError(action.actionId, 'edit');
          return;
        }
        void run(action, 'cancel', { editedByUser: true }).then((done) => {
          if (done) return;
          // Saved, but not withdrawn: Confirm must not stay on offer.
          patch((c) =>
            patchTaliAction(c, action.actionId, { editedByUser: true }),
          );
          setError(action.actionId, 'editCancel');
        });
      };
      setError(action.actionId, null);
      if (action.type === 'agenda.create_event') {
        openModalForTali(
          { title: String(p.title ?? ''), onSaving, onSaved },
          { start, end },
        );
        return;
      }
      if (!action.target) return;
      setBusy(action.actionId);
      try {
        const event = await getEventById(action.target.id);
        openModalForTali(
          { onSaving, onSaved },
          {
            event: {
              ...event,
              id: event.event_id,
              start,
              end,
            },
          },
        );
      } catch {
        setError(action.actionId, 'generic');
      } finally {
        setBusy(null);
      }
    },
    [openModalForTali, patch, run, setBusy, setError],
  );

  return { run, edit, busy, errors };
};
