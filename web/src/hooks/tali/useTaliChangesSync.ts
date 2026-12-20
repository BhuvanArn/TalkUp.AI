import { taliChangedObjects } from '@/services/tali/actions';
import type { TaliMessage } from '@/services/tali/types';
import useTaliChangesStore from '@/stores/useTaliChangesStore';
import { useEffect, useRef } from 'react';

interface TaliChangesSync {
  /** Tali's panel is open */
  isOpen: boolean;
  /** The conversation on screen; null for a new one */
  conversationId: string | null;
  /** Its messages, with their receipts */
  messages: TaliMessage[] | undefined;
  /** The page the user is on */
  pathname: string;
}

/**
 * Keeps the page's borders in step with Tali (G2):
 *
 * - while the panel is open on a conversation, the objects its `done`
 *   actions changed are bordered; closing Tali, a new conversation or an
 *   Undo takes the border away;
 * - after « Voir » on a phone, which closes Tali, the object stays bordered
 *   until the user leaves the page it opened, or opens Tali on another
 *   conversation;
 * - a receipt's refusal is forgotten once the user opens another conversation.
 */
export const useTaliChangesSync = ({
  isOpen,
  conversationId,
  messages,
  pathname,
}: TaliChangesSync) => {
  const setLive = useTaliChangesStore((s) => s.setLive);
  useEffect(() => {
    setLive(
      isOpen && conversationId && messages ? taliChangedObjects(messages) : {},
    );
  }, [conversationId, isOpen, messages, setLive]);

  // A refusal is said under its receipt while the user is on that
  // conversation; coming back to it later, the receipt shows only its status.
  const clearActionErrors = useTaliChangesStore((s) => s.clearActionErrors);
  useEffect(() => {
    clearActionErrors();
  }, [conversationId, clearActionErrors]);

  const pinned = useTaliChangesStore((s) => s.pinned);
  const unpin = useTaliChangesStore((s) => s.unpin);
  // The pin is made before the page it shows opens: it only goes once the
  // user has been on that page and left it.
  const reached = useRef<{ pin: typeof pinned; on: boolean }>({
    pin: null,
    on: false,
  });
  useEffect(() => {
    if (reached.current.pin !== pinned) {
      reached.current = { pin: pinned, on: false };
    }
    if (!pinned) return;
    if (isOpen && conversationId !== pinned.conversationId) unpin();
    else if (pathname === pinned.path) reached.current.on = true;
    else if (reached.current.on) unpin();
  }, [conversationId, isOpen, pathname, pinned, unpin]);
};
