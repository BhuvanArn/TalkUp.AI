import { Button } from '@/components/atoms/button';
import { Icon } from '@/components/atoms/icon';
import { useMediaQuery } from '@/hooks/ui/useMediaQuery';
import React, { useCallback, useEffect, useLayoutEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';

/**
 * TaliComposer
 *
 * Tali's message field, as a card (piste B of `tali-fenetre`, with the card
 * of piste A): a field of two lines that grows up to eight before it scrolls,
 * and the send button at the bottom right. Enter sends, Shift+Enter starts a
 * new line; on a touch screen, whose keyboard has no Shift+Enter, Enter starts
 * a new line and the button sends. While Tali answers, sending is blocked and
 * the send button becomes Stop; the field stays enabled, so keyboard focus is
 * not lost and the next question can be written meanwhile.
 *
 * The card is the field's frame: a click anywhere in it goes to the field,
 * and it takes the accent ring while the field has focus.
 *
 * @example
 * <TaliComposer value={value} onChange={setValue} onSend={send} isLoading={isStreaming} onStop={stop} />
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
  /** Stops the answer: while `isLoading`, the send button becomes Stop */
  onStop?: () => void;
  /** Ref forwarded to the textarea, so the panel can focus it on open */
  inputRef?: React.Ref<HTMLTextAreaElement>;
}

// Fallback for `text-body-m` (14 px at 1.5) when the line height can't be read.
const LINE = 21;
const MIN_LINES = 2;
const MAX_LINES = 8;
// Same text box for the field and its measuring copy.
const TEXT_CLASS =
  'block w-full resize-none bg-transparent p-0 text-body-m text-text';

export const TaliComposer = ({
  value,
  onChange,
  onSend,
  isLoading = false,
  onStop,
  inputRef,
}: TaliComposerProps) => {
  const { t } = useTranslation('app');
  const fieldRef = useRef<HTMLTextAreaElement | null>(null);
  const mirrorRef = useRef<HTMLTextAreaElement>(null);
  const touch = useMediaQuery('(pointer: coarse)');
  const canSend = value.trim().length > 0 && !isLoading;
  const canStop = isLoading && !!onStop;

  const send = () => {
    if (!canSend) return;
    onSend();
    // A keyboard user who pressed the button keeps typing in the field.
    fieldRef.current?.focus();
  };

  // Grow with the text. The height is measured on a hidden copy of the field,
  // so the field itself never shrinks to measure: shrinking would move the
  // conversation above it, and flash a scrollbar while the text overflows.
  // (`field-sizing: content` would do it in CSS, but not in Firefox yet.)
  const resize = useCallback(() => {
    const field = fieldRef.current;
    const mirror = mirrorRef.current;
    if (!field || !mirror) return;
    const line = parseFloat(getComputedStyle(field).lineHeight) || LINE;
    const min = MIN_LINES * line;
    const max = MAX_LINES * line;
    mirror.value = field.value;
    const content = mirror.scrollHeight;
    field.style.height = `${Math.min(Math.max(content, min), max)}px`;
    field.style.overflowY = content > max ? 'auto' : 'hidden';
  }, []);

  useLayoutEffect(resize, [value, resize]);

  // The wrapping also changes with the width (a phone turned, the panel
  // resized) and once the font has loaded.
  useEffect(() => {
    const field = fieldRef.current;
    if (!field || typeof ResizeObserver === 'undefined') return;
    let width = field.clientWidth;
    const observer = new ResizeObserver(() => {
      if (field.clientWidth === width) return;
      width = field.clientWidth;
      resize();
    });
    observer.observe(field);
    document.fonts?.ready.then(resize).catch(() => {});
    return () => observer.disconnect();
  }, [resize]);

  const setRefs = useCallback(
    (node: HTMLTextAreaElement | null) => {
      fieldRef.current = node;
      if (typeof inputRef === 'function') inputRef(node);
      else if (inputRef)
        (inputRef as React.RefObject<HTMLTextAreaElement | null>).current =
          node;
    },
    [inputRef],
  );

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    // Enter while an input method composes (Japanese, Chinese…) confirms the
    // word: it must not send. Safari ends the composition before this event,
    // so it only shows in `keyCode` 229.
    const composing =
      e.nativeEvent.isComposing || e.nativeEvent.keyCode === 229;
    if (e.key === 'Enter' && !e.shiftKey && !composing && !touch) {
      e.preventDefault();
      send();
    }
  };

  return (
    // eslint-disable-next-line jsx-a11y/click-events-have-key-events -- the card only forwards a pointer click to its field, which keyboard users reach directly.
    <div
      onClick={(e) => {
        if (!(e.target as Element).closest('button, textarea'))
          fieldRef.current?.focus();
      }}
      className="flex cursor-text flex-col gap-2 rounded-card border border-border-input bg-background p-3 has-[textarea:focus]:border-accent has-[textarea:focus]:ring-1 has-[textarea:focus]:ring-accent"
    >
      <div className="relative">
        <textarea
          ref={setRefs}
          name="message"
          rows={MIN_LINES}
          aria-label={t('chat.input.label')}
          placeholder={t('chat.input.placeholder')}
          // The on-screen Enter key says what it does.
          enterKeyHint={touch ? 'enter' : 'send'}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={handleKeyDown}
          className={`${TEXT_CLASS} placeholder:text-text-weakest outline-none`}
        />
        {/* The measuring copy: same width and text, out of sight and of reach. */}
        <textarea
          ref={mirrorRef}
          aria-hidden="true"
          tabIndex={-1}
          disabled
          rows={1}
          className={`${TEXT_CLASS} pointer-events-none invisible absolute inset-x-0 top-0 h-0 overflow-hidden`}
        />
      </div>
      <div className="flex items-center justify-end">
        {/* 40 px on a phone, 32 px from 640 px. A press keeps the focus (and
            the phone keyboard) in the field, and sending disables the button,
            which would drop the focus. */}
        <Button
          type="button"
          variant="contained"
          color="accent"
          size="md"
          circled
          onMouseDown={(e) => e.preventDefault()}
          onClick={canStop ? onStop : send}
          disabled={!canStop && !canSend}
          aria-label={t(canStop ? 'chat.input.stop' : 'chat.input.send')}
          className="shrink-0 sm:h-8 sm:w-8"
        >
          <Icon
            icon={canStop ? 'stop' : 'arrow-up'}
            size="sm"
            color="inherit"
          />
        </Button>
      </div>
    </div>
  );
};
