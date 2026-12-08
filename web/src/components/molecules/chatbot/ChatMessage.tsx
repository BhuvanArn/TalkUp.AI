import { TaliAvatar } from '@/components/atoms/tali-avatar';
import { useTranslation } from 'react-i18next';

/**
 * ChatMessage
 *
 * One turn of the conversation with Tali. Tali's turns are plain text next to
 * its avatar (less chat, more answer); the user's turns sit in a quiet bubble
 * on the right. While Tali writes, its avatar talks and the state is said in
 * words.
 *
 * @example
 * <ChatMessage variant="ai" message="Start with your latest project." timestamp="14:02" />
 * <ChatMessage variant="ai" isTyping />
 */
interface ChatMessageProps {
  /** The text content of the message */
  message?: string;
  /** 'ai' for Tali, 'user' for the current user */
  variant: 'ai' | 'user';
  /** Formatted timestamp string (e.g. "10:30") */
  timestamp?: string;
  /** When true, shows Tali talking and "Tali is writing…" instead of a message */
  isTyping?: boolean;
}

export const ChatMessage = ({
  message,
  variant,
  timestamp,
  isTyping = false,
}: ChatMessageProps) => {
  const { t } = useTranslation('app');

  if (variant === 'user') {
    return (
      <div className="flex flex-col items-end gap-1">
        <p className="max-w-[85%] rounded-card bg-surface-raised px-3 py-2 text-body-m text-text whitespace-pre-wrap">
          {message}
        </p>
        {timestamp && (
          <span className="text-body-s text-text-weaker">{timestamp}</span>
        )}
      </div>
    );
  }

  if (isTyping) {
    return (
      // No own live region: this sits inside ChatWindow's role="log", which
      // announces it once.
      <div className="flex items-center gap-2">
        <TaliAvatar size={24} state="parle" />
        <span className="text-body-s text-text-weaker">{t('chat.typing')}</span>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-[24px_1fr] gap-2 items-start">
      <TaliAvatar size={24} />
      <div className="flex flex-col gap-1">
        <p className="text-body-m text-text whitespace-pre-wrap">{message}</p>
        {timestamp && (
          <span className="text-body-s text-text-weaker">{timestamp}</span>
        )}
      </div>
    </div>
  );
};
