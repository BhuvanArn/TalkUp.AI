import { useEffect, useRef } from 'react';
import type { RefObject } from 'react';

export interface UseDismissOptions {
  /**
   * Elements outside `rootRef` where a press is not "outside" either, such as
   * a trigger rendered apart from the popover it opens.
   */
  ignore?: RefObject<HTMLElement | null>[];
}

/**
 * Closes a popover while it is open: on Escape, or on a mouse press outside
 * `rootRef` (and outside `options.ignore`). `onDismiss` gets the cause, so a
 * caller can send focus back to its trigger after Escape. The latest
 * `onDismiss` and `options` are always used, so callers can pass them inline.
 */
export function useDismiss(
  rootRef: RefObject<HTMLElement | null>,
  isOpen: boolean,
  onDismiss: (cause: 'escape' | 'outside') => void,
  options: UseDismissOptions = {},
) {
  const onDismissRef = useRef(onDismiss);
  const ignoreRef = useRef(options.ignore);
  useEffect(() => {
    onDismissRef.current = onDismiss;
    ignoreRef.current = options.ignore;
  });

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onDismissRef.current('escape');
    };
    const onMouseDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (!rootRef.current || rootRef.current.contains(target)) return;
      if (ignoreRef.current?.some((ref) => ref.current?.contains(target))) {
        return;
      }
      onDismissRef.current('outside');
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onMouseDown);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('mousedown', onMouseDown);
    };
  }, [isOpen, rootRef]);
}
