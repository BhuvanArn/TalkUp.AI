import type { TaliChange } from '@/services/tali/actions';
import type { TaliActionError } from '@/services/tali/errors';
import type { TaliActionTarget } from '@/services/tali/types';
import { useCallback } from 'react';
import { create } from 'zustand';

/** What « Voir » kept bordered after closing Tali on a phone. */
interface TaliPin {
  /** The object's key, `kind:id` */
  key: string;
  change: TaliChange;
  /** The conversation whose receipt it came from */
  conversationId: string;
  /** The page it was shown on: leaving it removes the border. */
  path: string;
}

interface TaliChangesStore {
  /**
   * The objects changed in the conversation on screen, while Tali's panel is
   * open, by key. Set by the panel from its receipts.
   */
  live: Record<string, TaliChange>;
  setLive: (live: Record<string, TaliChange>) => void;
  pinned: TaliPin | null;
  pin: (pin: TaliPin) => void;
  unpin: () => void;
  /**
   * Bumped when Tali changed notes: the notes list and an open note, which
   * are not in TanStack Query, read them again.
   */
  notesRevision: number;
  bumpNotes: () => void;
  /**
   * Why a receipt's last Confirm, Cancel or Undo failed, by action id. Kept
   * here, not in the receipts: a refusal reloads the conversation, which can
   * mount the receipts anew (a streamed answer gets its server id).
   */
  actionErrors: Record<string, TaliActionError>;
  setActionError: (actionId: string, error: TaliActionError | null) => void;
  /** Another conversation: its receipts start without old refusals. */
  clearActionErrors: () => void;
}

const sameLive = (
  a: Record<string, TaliChange>,
  b: Record<string, TaliChange>,
) => {
  const keys = Object.keys(a);
  return (
    keys.length === Object.keys(b).length && keys.every((k) => a[k] === b[k])
  );
};

/**
 * The page's side of Tali's receipts (G2): which objects get the accent
 * border and « Modifiée par Tali », and what to read again after a change.
 */
const useTaliChangesStore = create<TaliChangesStore>((set) => ({
  live: {},
  setLive: (live) => set((s) => (sameLive(s.live, live) ? s : { live })),
  pinned: null,
  pin: (pinned) => set({ pinned }),
  unpin: () => set((s) => (s.pinned ? { pinned: null } : s)),
  notesRevision: 0,
  bumpNotes: () => set((s) => ({ notesRevision: s.notesRevision + 1 })),
  actionErrors: {},
  setActionError: (actionId, error) =>
    set((s) => {
      if (!error && !(actionId in s.actionErrors)) return s;
      const actionErrors = { ...s.actionErrors };
      if (error) actionErrors[actionId] = error;
      else delete actionErrors[actionId];
      return { actionErrors };
    }),
  clearActionErrors: () =>
    set((s) => (Object.keys(s.actionErrors).length ? { actionErrors: {} } : s)),
}));

/**
 * Whether Tali changed this object, as the page shows it: bordered while
 * Tali's panel is open on the conversation that changed it, or after « Voir »
 * on a phone until the user leaves the page.
 */
export const useTaliChange = (
  kind: TaliActionTarget['kind'],
  id: string | null | undefined,
): TaliChange | null =>
  useTaliChangesStore((s) => {
    if (!id) return null;
    const key = `${kind}:${id}`;
    return s.live[key] ?? (s.pinned?.key === key ? s.pinned.change : null);
  });

/**
 * The same, for a list (a table's rows): a lookup by kind and id, which
 * changes when the changed objects do.
 */
export const useTaliChangeLookup = () => {
  const live = useTaliChangesStore((s) => s.live);
  const pinned = useTaliChangesStore((s) => s.pinned);
  return useCallback(
    (kind: TaliActionTarget['kind'], id: string): TaliChange | null => {
      const key = `${kind}:${id}`;
      return live[key] ?? (pinned?.key === key ? pinned.change : null);
    },
    [live, pinned],
  );
};

export default useTaliChangesStore;
