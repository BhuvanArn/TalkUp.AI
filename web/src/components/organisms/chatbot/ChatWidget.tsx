import { TALI_NAME } from '@/components/atoms/tali-avatar';
import {
  ChatWindow,
  Message,
  MessageText,
} from '@/components/organisms/chatbot/ChatWindow';
import { useChatContext } from '@/hooks/ui/useChatContext';
import { useTaliWelcome } from '@/hooks/ui/useTaliWelcome';
import { sendChatMessage } from '@/services/ai/http';
import { ChatHistoryItem } from '@/services/ai/types';
import useTaliStore, {
  TALI_PANEL_ID,
  TALI_TRIGGER_ID,
} from '@/stores/useTaliStore';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

// How many prior turns to send as context. Keeps the request small and bounded
// (the server also caps history), while giving the model enough to stay coherent.
const HISTORY_LIMIT = 10;

/**
 * ChatWidget
 *
 * Tali, the interview coach, mounted app-wide for signed-in users (backlog
 * G2). From 1024 px it is the right-hand column of the app shell, which pushes
 * the page aside instead of covering it; below that it slides over the page,
 * full screen on a phone. "Ask Tali" in the nav opens it (G1).
 *
 * The panel stays mounted while closed, hidden, so the conversation and the
 * field keep their content between two openings.
 */
export const ChatWidget = () => {
  const { t } = useTranslation('app');
  const isOpen = useTaliStore((s) => s.isOpen);
  const close = useTaliStore((s) => s.close);
  // The page the widget is on right now — sent as grounding context so the
  // assistant can answer about what the user is looking at.
  const pageContext = useChatContext();
  const [scopeRemoved, setScopeRemoved] = useState(false);
  const welcome = useTaliWelcome(pageContext, {
    enabled: isOpen,
    scopeRemoved,
  });
  // Messages hold keys and Dates, not translated or formatted text: ChatWindow
  // renders them in the active language.
  const [messages, setMessages] = useState<Message[]>([]);
  const [inputValue, setInputValue] = useState('');
  const [isTyping, setIsTyping] = useState(false);

  const inputRef = useRef<HTMLTextAreaElement>(null);
  // Monotonic counter for message ids — avoids duplicate React keys when a user
  // message and its AI reply land in the same millisecond.
  const msgId = useRef(0);
  // Guards against setting state after unmount when a reply resolves late.
  const mounted = useRef(true);

  // A different application on screen brings its chip back.
  const scopeId = welcome.candidateId ?? pageContext?.applicationId;
  useEffect(() => {
    setScopeRemoved(false);
  }, [scopeId]);

  const handleSend = useCallback(async () => {
    const text = inputValue.trim();
    if (!text || isTyping) return;

    const userMsg: Message = {
      id: `user-${(msgId.current += 1)}`,
      text: { raw: text },
      variant: 'user',
      sentAt: new Date(),
    };

    // Snapshot the prior turns before appending the new user message so we send
    // history that excludes the current question, matching the API contract.
    const history: ChatHistoryItem[] = messages
      .slice(-HISTORY_LIMIT)
      .map((m) => ({
        role: m.variant === 'ai' ? 'assistant' : 'user',
        content: 'key' in m.text ? t(m.text.key) : m.text.raw,
      }));

    setMessages((prev) => [...prev, userMsg]);
    setInputValue('');
    setIsTyping(true);

    let replyText: MessageText = { key: 'chat.error' };
    try {
      const { reply } = await sendChatMessage({
        message: text,
        history,
        ...(welcome.context ? { context: welcome.context } : {}),
      });
      replyText = { raw: reply };
    } catch {
      // Fall back to the error message; the details are logged in the service.
    }

    if (!mounted.current) return;

    const aiMsg: Message = {
      id: `ai-${(msgId.current += 1)}`,
      text: replyText,
      variant: 'ai',
      sentAt: new Date(),
    };
    setMessages((prev) => [...prev, aiMsg]);
    setIsTyping(false);
  }, [inputValue, isTyping, messages, welcome.context, t]);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      // Whenever the shell drops the panel (signed out, a public page), close
      // it so the shell keeps no column for it.
      close();
    };
  }, [close]);

  const panelRef = useRef<HTMLElement>(null);

  // A suggestion waits in the field: the user can edit it before sending.
  const pickSuggestion = useCallback((text: string) => {
    setInputValue(text);
    inputRef.current?.focus();
  }, []);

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
          messages={messages}
          inputValue={inputValue}
          onInputChange={setInputValue}
          onSend={handleSend}
          onClose={close}
          onPickSuggestion={pickSuggestion}
          // The chip's button goes with it: focus moves to the field rather
          // than falling to the page, where Escape would no longer close Tali.
          onRemoveScope={() => {
            setScopeRemoved(true);
            inputRef.current?.focus();
          }}
          welcome={welcome}
          isTyping={isTyping}
          inputRef={inputRef}
        />
      </div>
    </aside>
  );
};
