import { type KeyboardEvent, type RefObject, useRef } from 'react';

/**
 * Arrow up in an empty field brings the last message sent back, then the ones
 * before it; arrow down comes forward again, to the empty field. As in a
 * terminal, so a question is asked again or reworded without typing it twice.
 *
 * The arrows only walk while the field shows a recalled message as it was sent,
 * with the caret at its end: once it is edited, or the caret moved, they move
 * the caret as usual. A draft is never replaced.
 *
 * Returns the key handler; `true` means the key was used.
 */
export function useMessageRecall({
  sent,
  value,
  onChange,
  fieldRef,
}: {
  /** The messages the person sent, oldest first. */
  sent: string[];
  value: string;
  onChange: (value: string) => void;
  fieldRef: RefObject<HTMLTextAreaElement | null>;
}) {
  const shown = useRef<number | null>(null);

  return (event: KeyboardEvent<HTMLTextAreaElement>): boolean => {
    if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return false;
    if (event.shiftKey || event.altKey || event.ctrlKey || event.metaKey) {
      return false;
    }
    // The same question asked twice in a row is one step.
    const history = sent.filter(
      (text, i) => text.trim() !== '' && text !== sent[i - 1],
    );
    const field = event.currentTarget;
    const atEnd =
      field.selectionStart === value.length &&
      field.selectionEnd === value.length;
    const isRecalled =
      shown.current !== null &&
      value !== '' &&
      value === history[shown.current] &&
      atEnd;
    if (value !== '' && !isRecalled) return false;

    const from = isRecalled ? shown.current! : history.length;
    const to = event.key === 'ArrowUp' ? from - 1 : from + 1;
    // Nothing older: the message stays. Nothing newer: the field empties.
    if (to < 0) {
      event.preventDefault();
      return true;
    }
    if (to >= history.length) {
      if (!isRecalled) return false;
      shown.current = null;
      event.preventDefault();
      onChange('');
      return true;
    }
    shown.current = to;
    event.preventDefault();
    onChange(history[to]);
    // Once React has written the value: a browser may leave the caret at 0, and
    // does not scroll to it in a message longer than the field.
    requestAnimationFrame(() => {
      const el = fieldRef.current;
      if (!el) return;
      el.setSelectionRange(el.value.length, el.value.length);
      el.scrollTop = el.scrollHeight;
    });
    return true;
  };
}
