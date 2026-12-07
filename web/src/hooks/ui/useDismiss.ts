import { useEffect, useRef } from 'react';
import type { RefObject } from 'react';

/**
 * Closes a popover while it is open: on Escape, or on a mouse press outside
 * `rootRef`. `onDismiss` gets the cause, so a caller can send focus back to its
 * trigger after Escape. The latest `onDismiss` is always used, so callers can
 * pass an inline function.
 */
export function useDismiss(
  rootRef: RefObject<HTMLElement | null>,
  isOpen: boolean,
  onDismiss: (cause: 'escape' | 'outside') => void,
) {
  const onDismissRef = useRef(onDismiss);
  useEffect(() => {
    onDismissRef.current = onDismiss;
  });

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onDismissRef.current('escape');
    };
    const onMouseDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        onDismissRef.current('outside');
      }
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onMouseDown);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('mousedown', onMouseDown);
    };
  }, [isOpen, rootRef]);
}
