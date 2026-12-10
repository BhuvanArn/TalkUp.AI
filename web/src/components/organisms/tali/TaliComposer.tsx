import { Icon } from '@/components/atoms/icon';
import React, { useLayoutEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';

/**
 * TaliComposer
 *
 * Tali's message field, as a card (piste B of `tali-fenetre`, with the card
 * of piste A): a field of two lines that grows up to eight before it scrolls,
 * and the send button at the bottom right. Enter sends, Shift+Enter starts a
 * new line. Sending is blocked while Tali answers, but the field stays
 * enabled so keyboard focus is not lost.
 *
 * The card is the field's frame: a click anywhere in it goes to the field,
 * and it takes the focus ring while the field has focus.
 *
 * @example
 * <TaliComposer value={value} onChange={setValue} onSend={send} isLoading={isTyping} />
 */
interface TaliComposerProps {
  /** Current value of the field */
  value: string;
  /** Callback fired on each keystroke */
  onChange: (value: string) => void;
  /** Callback fired when the user sends a message */
  onSend: () => void;
  /** When true, blocks sending while Tali answers */
  isLoading?: boolean;
  /** Ref forwarded to the textarea, so the panel can focus it on open */
  inputRef?: React.Ref<HTMLTextAreaElement>;
}

// `text-body-m` lines are 21 px (14 px at 1.5): two lines at rest, eight before scrolling.
const LINE = 21;
const MIN_HEIGHT = 2 * LINE;
const MAX_HEIGHT = 8 * LINE;

export const TaliComposer = ({
  value,
  onChange,
  onSend,
  isLoading = false,
  inputRef,
}: TaliComposerProps) => {
  const { t } = useTranslation('app');
  const fieldRef = useRef<HTMLTextAreaElement | null>(null);
  const canSend = value.trim().length > 0 && !isLoading;

  const send = () => {
    if (canSend) onSend();
  };

  // Grow with the text. `field-sizing: content` would do it in CSS, but
  // Firefox does not support it yet.
  useLayoutEffect(() => {
    const field = fieldRef.current;
    if (!field) return;
    field.style.height = 'auto';
    field.style.height = `${Math.min(Math.max(field.scrollHeight, MIN_HEIGHT), MAX_HEIGHT)}px`;
  }, [value]);

  const setRefs = (node: HTMLTextAreaElement | null) => {
    fieldRef.current = node;
    if (typeof inputRef === 'function') inputRef(node);
    else if (inputRef)
      (inputRef as React.MutableRefObject<HTMLTextAreaElement | null>).current =
        node;
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    // Enter while an input method composes (Japanese, Chinese…) confirms the
    // word: it must not send.
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      send();
    }
  };

  return (
    // eslint-disable-next-line jsx-a11y/click-events-have-key-events -- the card only forwards a pointer click to its field, which keyboard users reach directly.
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) fieldRef.current?.focus();
      }}
      className="flex cursor-text flex-col gap-2 rounded-card border border-border-strong bg-background p-3 focus-within:border-accent focus-within:ring-1 focus-within:ring-accent"
    >
      <textarea
        ref={setRefs}
        name="message"
        rows={2}
        aria-label={t('chat.input.label')}
        placeholder={t('chat.input.placeholder')}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={handleKeyDown}
        className="block w-full resize-none bg-transparent text-body-m text-text placeholder:text-text-weaker outline-none"
        style={{ minHeight: MIN_HEIGHT, maxHeight: MAX_HEIGHT }}
      />
      <div className="flex items-center justify-end">
        {/* design-ok: a round send button, as in the assistants users know
            (piste A of tali-fenetre, chosen on 2026-12-09). */}
        <button
          type="button"
          onClick={send}
          disabled={!canSend}
          aria-label={t('chat.input.send')}
          className="focus-ring inline-flex size-10 shrink-0 cursor-pointer items-center justify-center rounded-full bg-accent text-on-accent hover:bg-accent-hover disabled:cursor-default disabled:bg-surface-raised disabled:text-text-weaker sm:size-8"
        >
          <Icon icon="arrow-up" size="sm" color="inherit" />
        </button>
      </div>
    </div>
  );
};
