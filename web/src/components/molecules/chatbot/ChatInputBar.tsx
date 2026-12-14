import { Button } from '@/components/atoms/button';
import { ChatInput } from '@/components/atoms/chatbot/ChatInput';
import { Icon } from '@/components/atoms/icon';
import { useTranslation } from 'react-i18next';

/**
 * ChatInputBar
 *
 * The message field and its send button. Sending is blocked while Tali
 * answers, but the field stays enabled so keyboard focus is not lost.
 *
 * @example
 * <ChatInputBar value={value} onChange={setValue} onSend={send} isLoading={isTyping} />
 */
interface ChatInputBarProps {
  /** Current value of the text input */
  value: string;
  /** Callback fired on each keystroke */
  onChange: (value: string) => void;
  /** Callback fired when the user sends a message */
  onSend: () => void;
  /** When true, blocks sending while Tali answers */
  isLoading?: boolean;
  /** Ref forwarded to the underlying text input */
  inputRef?: React.Ref<HTMLInputElement>;
}

export const ChatInputBar = ({
  value,
  onChange,
  onSend,
  isLoading = false,
  inputRef,
}: ChatInputBarProps) => {
  const { t } = useTranslation('app');
  const canSend = value.trim().length > 0 && !isLoading;

  const handleSend = () => {
    if (canSend) onSend();
  };

  return (
    <div className="flex items-center gap-2">
      <ChatInput
        ref={inputRef}
        value={value}
        onChange={onChange}
        onSend={handleSend}
      />
      <Button
        type="button"
        variant="contained"
        color="accent"
        size="md"
        squared
        onClick={handleSend}
        disabled={!canSend}
        aria-label={t('chat.input.send')}
        className="shrink-0"
      >
        <Icon icon="send" size="sm" color="inherit" />
      </Button>
    </div>
  );
};
