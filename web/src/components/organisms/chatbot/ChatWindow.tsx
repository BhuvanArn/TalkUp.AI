import { Button } from '@/components/atoms/button';
import { Icon } from '@/components/atoms/icon';
import { IconAction } from '@/components/atoms/icon-action';
import { TALI_NAME, TaliAvatar } from '@/components/atoms/tali-avatar';
import { ChatInputBar } from '@/components/molecules/chatbot/ChatInputBar';
import { ChatMessage } from '@/components/molecules/chatbot/ChatMessage';
import { useLocale } from '@/hooks/i18n/useLocale';
import type { TaliWelcome } from '@/hooks/ui/useTaliWelcome';
import type { ParseKeys } from 'i18next';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

/**
 * ChatWindow
 *
 * The content of Tali's panel (ChatWidget holds the panel itself): a quiet
 * header (avatar, name, role, close), the conversation,
 * and the message field. With no message yet it shows the welcome screen
 * (backlog G6, piste B): who Tali is, one line on what it does, and three
 * suggestions built from the user's data that drop into the field. The
 * application Tali is grounded on shows as a removable chip above the field.
 */

/**
 * Message content: a translation key for the app's own messages (error), or
 * raw text typed by the user or returned by the API. Keys are translated at
 * render so they follow a language switch.
 */
export type MessageText = { key: ParseKeys<'app'> } | { raw: string };

export interface Message {
  /** Unique identifier for the message */
  id: string;
  /** Text content */
  text: MessageText;
  /** 'ai' for Tali's messages, 'user' for the user's */
  variant: 'ai' | 'user';
  /** When the message was sent; formatted in the active locale at render */
  sentAt: Date;
}

const formatTime = (date: Date, intlLocale: string) =>
  date.toLocaleTimeString(intlLocale, { hour: '2-digit', minute: '2-digit' });

interface ChatWindowProps {
  /** Whether the panel is open: Tali greets and moves only then */
  isOpen: boolean;
  /** List of messages to display */
  messages: Message[];
  /** Current value of the input */
  inputValue: string;
  /** Callback fired on input change */
  onInputChange: (value: string) => void;
  /** Callback fired when the user sends a message */
  onSend: () => void;
  /** Closes the window */
  onClose: () => void;
  /** Puts a welcome suggestion in the field, without sending it */
  onPickSuggestion: (text: string) => void;
  /** Stops grounding the chat on the application of the chip */
  onRemoveScope: () => void;
  /** Welcome suggestions and grounding, from useTaliWelcome */
  welcome: TaliWelcome;
  /** When true, Tali is writing its answer */
  isTyping?: boolean;
  /** Ref forwarded to the text input so the widget can focus it on open */
  inputRef?: React.Ref<HTMLInputElement>;
}

const Welcome = ({
  welcome,
  onPick,
  isOpen,
}: {
  welcome: TaliWelcome;
  onPick: (text: string) => void;
  isOpen: boolean;
}) => {
  const { t } = useTranslation('app');
  // Tali smiles once the panel is open: the change is the greeting. The panel
  // stays mounted while closed, so the smile resets on each opening.
  const [smile, setSmile] = useState(false);
  useEffect(() => {
    if (!isOpen) {
      setSmile(false);
      return;
    }
    const id = setTimeout(() => setSmile(true), 200);
    return () => clearTimeout(id);
  }, [isOpen]);

  return (
    <div className="mt-auto flex flex-col items-start">
      <TaliAvatar size={56} state={smile ? 'sourire' : 'repos'} />
      <h2 className="mt-4 mb-1 font-display text-h5 text-text">
        {t('chat.welcome.title')}
      </h2>
      <p className="text-body-m text-text-weaker">{t('chat.welcome.line')}</p>
      {welcome.label && (
        <p className="mt-6 mb-2 text-body-s font-semibold text-text-weak">
          {welcome.label}
        </p>
      )}
      {/* While the applications load, no suggestion yet: they would swap
          under the pointer. */}
      <ul
        className={`flex w-full flex-col gap-2 ${welcome.label ? '' : 'mt-6'}`}
        aria-label={t('chat.welcome.suggestions')}
        aria-busy={welcome.loading || undefined}
      >
        {welcome.suggestions.map((s) => (
          <li key={s}>
            <button
              type="button"
              onClick={() => onPick(s)}
              className="focus-ring w-full min-h-10 rounded-button border border-border-strong bg-background px-3 py-2 text-left text-body-m font-medium text-text cursor-pointer hover:border-accent hover:bg-accent-weaker"
            >
              {s}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
};

export const ChatWindow = ({
  isOpen,
  messages,
  inputValue,
  onInputChange,
  onSend,
  onClose,
  onPickSuggestion,
  onRemoveScope,
  welcome,
  isTyping = false,
  inputRef,
}: ChatWindowProps) => {
  const { t } = useTranslation('app');
  const { intlLocale } = useLocale();
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isTyping]);

  const isEmpty = messages.length === 0 && !isTyping;
  // Tali looks at what it is busy with: the text it writes, or the field once
  // a question waits there.
  const gaze = isTyping ? 'text' : inputValue.trim() ? 'field' : 'person';

  return (
    <div className="flex h-full flex-col">
      <div className="flex h-14 shrink-0 items-center gap-3 pl-4 pr-2">
        <TaliAvatar size={32} gaze={gaze} idle={isOpen} />
        <div className="flex-1 min-w-0">
          <p className="font-display text-body-l font-semibold leading-tight text-text">
            {TALI_NAME}
          </p>
          <p className="text-body-s text-text-weaker">
            {t('chat.window.role')}
          </p>
        </div>
        <Button
          type="button"
          variant="text"
          color="neutral"
          size="sm"
          squared
          onClick={onClose}
          aria-label={t('chat.close')}
        >
          <Icon icon="caret-double-right" size="sm" color="inherit" />
        </Button>
      </div>

      <div className="flex flex-1 flex-col overflow-y-auto p-4">
        {/* The welcome is not conversation: it stays out of the live log, so
            its suggestions are not read out as they appear. */}
        {isEmpty && (
          <Welcome
            welcome={welcome}
            onPick={onPickSuggestion}
            isOpen={isOpen}
          />
        )}
        <div
          role="log"
          aria-live="polite"
          aria-label={t('chat.window.messages')}
          className={`flex flex-col gap-4 ${isEmpty ? '' : 'mt-auto'}`}
        >
          {messages.map((msg) => (
            <ChatMessage
              key={msg.id}
              variant={msg.variant}
              message={'key' in msg.text ? t(msg.text.key) : msg.text.raw}
              timestamp={formatTime(msg.sentAt, intlLocale)}
            />
          ))}
          {isTyping && <ChatMessage variant="ai" isTyping />}
        </div>
        <div ref={bottomRef} />
      </div>

      <div className="shrink-0 px-4 pt-3 pb-4">
        {welcome.scope && (
          <span className="mb-2 inline-flex h-7 items-center gap-2 rounded-button bg-surface-raised pl-2 pr-0.5 text-body-s text-text-weak">
            <Icon icon="applications" size="xs" color="inherit" />
            {t('chat.scope.label', { company: welcome.scope.companyName })}
            <IconAction
              icon="times"
              size="xs"
              color="text-weakest"
              onClick={onRemoveScope}
              ariaLabel={t('chat.scope.remove', {
                company: welcome.scope.companyName,
              })}
              className="hover:bg-surface-raised-hover"
            />
          </span>
        )}
        <ChatInputBar
          value={inputValue}
          onChange={onInputChange}
          onSend={onSend}
          isLoading={isTyping}
          inputRef={inputRef}
        />
      </div>
    </div>
  );
};
