import { TaliAvatar } from '@/components/atoms/tali-avatar';
import {
  ChatWindow,
  Message,
  MessageText,
} from '@/components/organisms/chatbot/ChatWindow';
import { useChatContext } from '@/hooks/ui/useChatContext';
import { useDragFAB } from '@/hooks/ui/useDragFAB';
import { useTaliWelcome } from '@/hooks/ui/useTaliWelcome';
import { sendChatMessage } from '@/services/ai/http';
import { ChatHistoryItem } from '@/services/ai/types';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

// How many prior turns to send as context. Keeps the request small and bounded
// (the server also caps history), while giving the model enough to stay coherent.
const HISTORY_LIMIT = 10;

// How long Tali's wink lasts when the pointer reaches the open button.
const WINK_MS = 560;

/**
 * ChatWidget
 *
 * Tali, the interview coach, mounted app-wide for signed-in users. Until the
 * assistant gets its column and its nav entry (backlog G1/G2), it opens from a
 * draggable button that is Tali's own face.
 */
export const ChatWidget = () => {
  const { t } = useTranslation('app');
  const [isOpen, setIsOpen] = useState(false);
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
  const [winking, setWinking] = useState(false);

  const fabRef = useRef<HTMLButtonElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  // Monotonic counter for message ids — avoids duplicate React keys when a user
  // message and its AI reply land in the same millisecond.
  const msgId = useRef(0);
  // Guards against setting state after unmount when a reply resolves late.
  const mounted = useRef(true);
  const winkTimer = useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined,
  );

  const { position, onMouseDown, onTouchStart, isDragging } = useDragFAB();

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
      clearTimeout(winkTimer.current);
    };
  }, []);

  const handleFabClick = () => {
    if (isDragging.current) return;
    setIsOpen((prev) => !prev);
  };

  const wink = () => {
    if (isOpen || winking) return;
    setWinking(true);
    winkTimer.current = setTimeout(() => setWinking(false), WINK_MS);
  };

  const closeChat = useCallback(() => {
    setIsOpen(false);
    fabRef.current?.focus();
  }, []);

  // A suggestion waits in the field: the user can edit it before sending.
  const pickSuggestion = useCallback((text: string) => {
    setInputValue(text);
    inputRef.current?.focus();
  }, []);

  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isOpen) closeChat();
    };
    document.addEventListener('keydown', handleKey);
    return () => document.removeEventListener('keydown', handleKey);
  }, [isOpen, closeChat]);

  // Move focus into the panel when it opens so keyboard and screen-reader users
  // land inside the dialog rather than tabbing through the page behind it.
  useEffect(() => {
    if (isOpen) inputRef.current?.focus();
  }, [isOpen]);

  return (
    <div
      className="fixed z-50"
      style={{
        bottom: `${24 - position.y}px`,
        right: `${24 - position.x}px`,
      }}
    >
      {isOpen && (
        <div className="absolute bottom-16 right-0 origin-bottom-right">
          <ChatWindow
            messages={messages}
            inputValue={inputValue}
            onInputChange={setInputValue}
            onSend={handleSend}
            onClose={closeChat}
            onPickSuggestion={pickSuggestion}
            onRemoveScope={() => setScopeRemoved(true)}
            welcome={welcome}
            isTyping={isTyping}
            inputRef={inputRef}
          />
        </div>
      )}

      {/* Tali's face is the open button until the nav entry exists (G1). */}
      <button
        type="button"
        ref={fabRef}
        onClick={handleFabClick}
        onMouseDown={onMouseDown}
        onTouchStart={onTouchStart}
        onMouseEnter={wink}
        onFocus={(e) => {
          // Keyboard focus only: a click also focuses the button.
          if (e.currentTarget.matches(':focus-visible')) wink();
        }}
        aria-label={isOpen ? t('chat.close') : t('chat.open')}
        aria-expanded={isOpen}
        className="focus-ring block cursor-grab rounded-card shadow-lg select-none active:cursor-grabbing"
      >
        <TaliAvatar size={56} state={winking ? 'clin' : 'repos'} />
      </button>
    </div>
  );
};
