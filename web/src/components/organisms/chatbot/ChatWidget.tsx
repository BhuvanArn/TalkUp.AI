import { TALI_NAME } from '@/components/atoms/tali-avatar';
import {
  ChatWindow,
  type TaliNavigation,
} from '@/components/organisms/chatbot/ChatWindow';
import { useTaliStream } from '@/hooks/tali/useTaliStream';
import { useChatContext } from '@/hooks/ui/useChatContext';
import { useTaliWelcome } from '@/hooks/ui/useTaliWelcome';
import { toTaliContext } from '@/services/tali/context';
import { useTaliConversation } from '@/services/tali/hooks';
import type { TaliContextItem } from '@/services/tali/types';
import useTaliStore, {
  TALI_PANEL_ID,
  TALI_TRIGGER_ID,
} from '@/stores/useTaliStore';
import { isAxiosError } from 'axios';
import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * ChatWidget
 *
 * Tali, the interview coach, mounted app-wide for signed-in users (backlog
 * G2). From 1024 px it is the right-hand column of the app shell, which pushes
 * the page aside instead of covering it; below that it slides over the page,
 * full screen on a phone. "Ask Tali" in the nav opens it (G1).
 *
 * The panel stays mounted while closed, hidden, so the conversation and the
 * field keep their content between two openings. The conversation lives on
 * the server (`/tali`): its messages come from the query cache, which the
 * answer stream fills as it arrives (`useTaliStream`).
 */
export const ChatWidget = () => {
  const isOpen = useTaliStore((s) => s.isOpen);
  const close = useTaliStore((s) => s.close);
  const conversationId = useTaliStore((s) => s.conversationId);
  const setConversationId = useTaliStore((s) => s.setConversationId);
  const inputValue = useTaliStore((s) => s.draft);
  const setInputValue = useTaliStore((s) => s.setDraft);
  // The page the widget is on right now — sent as grounding context so the
  // assistant can answer about what the user is looking at.
  const pageContext = useChatContext();
  const [scopeRemoved, setScopeRemoved] = useState(false);
  const welcome = useTaliWelcome(pageContext, {
    enabled: isOpen,
    scopeRemoved,
  });

  const inputRef = useRef<HTMLTextAreaElement>(null);

  // A different application on screen brings its chip back.
  const scopeId = welcome.candidateId ?? pageContext?.applicationId;
  useEffect(() => {
    setScopeRemoved(false);
  }, [scopeId]);

  // The server could not read the application of the chip (deleted, or no
  // longer the user's): the chip goes, as if removed by hand.
  const onContextSkipped = useCallback(
    (item: TaliContextItem) => {
      if (
        item.kind === 'application' &&
        item.id === welcome.scope?.applicationId
      )
        setScopeRemoved(true);
    },
    [welcome.scope?.applicationId],
  );

  const conversation = useTaliConversation(conversationId);
  const stream = useTaliStream({ onContextSkipped });
  const { send: sendToTali } = stream;

  // A conversation deleted or purged meanwhile: back to a new one.
  useEffect(() => {
    if (
      isAxiosError(conversation.error) &&
      conversation.error.response?.status === 404
    )
      setConversationId(null);
  }, [conversation.error, setConversationId]);

  // The welcome, a conversation, or the history in its place.
  const [view, setView] = useState<TaliNavigation['view']>('chat');
  const { dismissNotice } = stream;

  // Each move lands in the field, ready for the next question; a notice
  // belongs to the conversation it was shown in.
  const goTo = useCallback(
    (id: string | null) => {
      setConversationId(id);
      setView('chat');
      dismissNotice();
      requestAnimationFrame(() =>
        inputRef.current?.focus({ preventScroll: true }),
      );
    },
    [dismissNotice, setConversationId],
  );

  const nav: TaliNavigation = {
    view,
    conversationId,
    streamingId: stream.streamingId,
    loading: !!conversationId && conversation.isPending,
    loadFailed: !!conversationId && conversation.isError,
    onReload: () => conversation.refetch(),
    onNew: () => goTo(null),
    onOpen: goTo,
    onShowHistory: () => setView('history'),
    onBack: () => goTo(conversationId),
    // The conversation on screen is gone: back to the welcome, in the history.
    onDeleted: (id) => {
      if (id === 'all' || id === conversationId) setConversationId(null);
    },
  };

  const handleSend = useCallback(async () => {
    const text = inputValue.trim();
    // A conversation not loaded yet (or that failed to load) has nothing to
    // write the question and its answer into: sending waits for it.
    const unloaded = !!conversationId && !conversation.data;
    if (!text || stream.isStreaming || unloaded) return;
    setInputValue('');
    const accepted = await sendToTali(text, toTaliContext(welcome.context));
    // Refused before Tali answered: the question comes back to the field,
    // unless the user already started another one.
    if (!accepted && !useTaliStore.getState().draft) setInputValue(text);
  }, [
    conversationId,
    conversation.data,
    inputValue,
    stream.isStreaming,
    sendToTali,
    setInputValue,
    welcome.context,
  ]);

  useEffect(() => {
    return () => {
      // Whenever the shell drops the panel (signed out, a public page), close
      // it so the shell keeps no column for it.
      close();
    };
  }, [close]);

  const panelRef = useRef<HTMLElement>(null);

  // A suggestion waits in the field: the user can edit it before sending.
  const pickSuggestion = useCallback(
    (text: string) => {
      setInputValue(text);
      inputRef.current?.focus();
    },
    [setInputValue],
  );

  // Focus follows the panel. On open it goes to the field, so keyboard and
  // screen-reader users land there rather than in the page beside it;
  // `preventScroll`, or the still-narrow column scrolls sideways to show the
  // field and its content jumps while it slides in. On close it goes back to
  // "Ask Tali", after the render: below `lg` the page and the nav are inert
  // while Tali is open, so the trigger cannot take focus any earlier. Only when
  // focus was in the panel, or lost with it: a click elsewhere keeps its focus.
  const wasOpen = useRef(false);
  useEffect(() => {
    if (isOpen) {
      inputRef.current?.focus({ preventScroll: true });
    } else if (wasOpen.current) {
      const active = document.activeElement;
      if (
        !active ||
        active === document.body ||
        panelRef.current?.contains(active)
      ) {
        document.getElementById(TALI_TRIGGER_ID)?.focus();
      }
    }
    wasOpen.current = isOpen;
  }, [isOpen]);

  return (
    <aside
      id={TALI_PANEL_ID}
      ref={panelRef}
      aria-label={TALI_NAME}
      // Closed: out of reach at once, while it still slides away.
      inert={!isOpen}
      // Escape closes Tali only from inside it: on the page beside it, Escape
      // belongs to the page (a modal, a menu).
      onKeyDown={(e) => {
        if (e.key === 'Escape') close();
      }}
      // `overflow-clip`, not `hidden`: a clipped box cannot be scrolled, so
      // focusing the field while the column is still narrow cannot shift its
      // content sideways.
      // Closed, it is also invisible once it has slid away. Only closing
      // transitions visibility, so it stays visible while it slides out;
      // opening shows it at once, so the field can take focus straight away.
      className={`fixed inset-y-0 right-0 z-50 w-full overflow-clip bg-surface-sidebar shadow-lg duration-240 ease-out motion-reduce:transition-none sm:w-108 sm:border-l sm:border-border lg:static lg:z-auto lg:h-screen lg:w-auto lg:translate-x-0 lg:border-l-0 lg:shadow-none ${
        isOpen
          ? 'visible translate-x-0 transition-[translate]'
          : 'invisible translate-x-full transition-[translate,visibility]'
      }`}
    >
      {/* Fixed width: while the column opens or closes, the content slides
          with its left edge instead of reflowing at every frame. */}
      <div className="h-full w-full sm:w-108">
        <ChatWindow
          isOpen={isOpen}
          messages={conversationId ? (conversation.data?.messages ?? []) : []}
          inputValue={inputValue}
          onInputChange={setInputValue}
          onSend={handleSend}
          onStop={stream.stop}
          onRetry={stream.regenerate}
          onClose={close}
          onPickSuggestion={pickSuggestion}
          // The chip's button goes with it: focus moves to the field rather
          // than falling to the page, where Escape would no longer close Tali.
          onRemoveScope={() => {
            setScopeRemoved(true);
            inputRef.current?.focus();
          }}
          welcome={welcome}
          isStreaming={stream.isStreaming}
          notice={stream.notice}
          inputRef={inputRef}
          nav={nav}
        />
      </div>
    </aside>
  );
};
