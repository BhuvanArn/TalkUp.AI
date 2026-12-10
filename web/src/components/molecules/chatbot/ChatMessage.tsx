/**
 * ChatMessage
 *
 * One question of the user to Tali, in a quiet bubble on the right. Tali's
 * answers have no bubble: they are `TaliAssistantMessage` (less chat, more
 * answer).
 *
 * @example
 * <ChatMessage message="What should I prepare?" timestamp="14:02" />
 */
interface ChatMessageProps {
  /** The text of the question */
  message: string;
  /** Formatted timestamp string (e.g. "10:30") */
  timestamp?: string;
}

export const ChatMessage = ({ message, timestamp }: ChatMessageProps) => (
  <div className="flex flex-col items-end gap-1">
    <p className="max-w-[85%] rounded-card bg-surface-raised px-3 py-2 text-body-m text-text whitespace-pre-wrap">
      {message}
    </p>
    {timestamp && (
      <span className="text-body-s text-text-weaker">{timestamp}</span>
    )}
  </div>
);
