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
  value: string;
  onChange: (value: string) => void;
  onSend: () => void;
  isLoading?: boolean;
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
