import { API_ROUTES } from '../api';
import axiosInstance from '../axiosInstance';
import type {
  TaliAction,
  TaliActionTarget,
  TaliConversation,
  TaliMessage,
} from './types';

/**
 * Tali's changes and their receipts (docs/architecture/tali-agent.md §10):
 * Confirm, Cancel and Undo, and what the web derives from the receipts.
 */

export type TaliActionVerb = 'confirm' | 'cancel' | 'undo';

/** Confirms, cancels or undoes an action; answers it as it now stands. */
export const runTaliAction = async (
  actionId: string,
  verb: TaliActionVerb,
): Promise<TaliAction> => {
  const { data } = await axiosInstance.post<TaliAction>(
    `${API_ROUTES.tali}/actions/${encodeURIComponent(actionId)}/${verb}`,
  );
  return data;
};

/** `application:<id>`: one key per object, for receipts and borders. */
export const taliTargetKey = (target: TaliActionTarget): string =>
  `${target.kind}:${target.id}`;

/** The receipts of one answer, one card per object (piste A + C). */
export interface TaliActionGroup {
  /** The object's key; the action's id for a creation not made yet. */
  key: string;
  target: TaliActionTarget | null;
  actions: TaliAction[];
}

/**
 * Groups an answer's actions by the object they change, in the order of each
 * object's first action. A creation not made yet has no object: it stays
 * alone.
 */
export const groupTaliActions = (actions: TaliAction[]): TaliActionGroup[] => {
  const groups: TaliActionGroup[] = [];
  for (const action of actions) {
    const key = action.target
      ? taliTargetKey(action.target)
      : `new:${action.actionId}`;
    const group = groups.find((g) => g.key === key);
    if (group) group.actions.push(action);
    else groups.push({ key, target: action.target, actions: [action] });
  }
  return groups;
};

/** Whether Undo is still offered: done, within its 24 h, not refused stale. */
export const canUndoTaliAction = (action: TaliAction, now = Date.now()) =>
  action.status === 'done' &&
  !action.stale &&
  !!action.expiresAt &&
  new Date(action.expiresAt).getTime() > now;

/** How the page names an object Tali changed: made by Tali, or changed. */
export type TaliChange = 'created' | 'changed';

/**
 * The objects Tali changed in a conversation, still changed: those of its
 * `done` actions, by key. An object Tali created says so, even if another
 * action changed it afterwards.
 */
export const taliChangedObjects = (
  messages: TaliMessage[],
): Record<string, TaliChange> => {
  const changed: Record<string, TaliChange> = {};
  for (const message of messages) {
    for (const action of message.actions ?? []) {
      if (action.status !== 'done' || !action.target) continue;
      const key = taliTargetKey(action.target);
      const created =
        action.type === 'note.create' || action.type === 'agenda.create_event';
      if (created || !changed[key]) {
        changed[key] = created ? 'created' : 'changed';
      }
    }
  }
  return changed;
};

/** Puts an action, as the server answered it, into its answer. */
export const withTaliAction = (
  conversation: TaliConversation,
  action: TaliAction,
  extra: Partial<TaliAction> = {},
): TaliConversation => ({
  ...conversation,
  messages: conversation.messages.map((m) => {
    if (
      m.messageId !== action.messageId &&
      !m.actions?.some((a) => a.actionId === action.actionId)
    ) {
      return m;
    }
    const actions = m.actions ?? [];
    const next = { ...action, ...extra };
    return {
      ...m,
      actions: actions.some((a) => a.actionId === action.actionId)
        ? actions.map((a) => (a.actionId === action.actionId ? next : a))
        : [...actions, next],
    };
  }),
});

/** Changes an action of the cache in place (web-only fields, a local state). */
export const patchTaliAction = (
  conversation: TaliConversation,
  actionId: string,
  patch: Partial<TaliAction>,
): TaliConversation => ({
  ...conversation,
  messages: conversation.messages.map((m) =>
    m.actions?.some((a) => a.actionId === actionId)
      ? {
          ...m,
          actions: m.actions.map((a) =>
            a.actionId === actionId ? { ...a, ...patch } : a,
          ),
        }
      : m,
  ),
});
