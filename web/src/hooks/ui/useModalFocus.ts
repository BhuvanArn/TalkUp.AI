import { type RefObject, useEffect, useRef } from 'react';

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * Keyboard side of a modal, while it is mounted: the focus starts on
 * `initialRef`, Tab stays inside `dialogRef`, Escape calls `onEscape`, and the
 * focus goes back to what opened it on close.
 */
export function useModalFocus(
  dialogRef: RefObject<HTMLElement | null>,
  initialRef: RefObject<HTMLElement | null>,
  onEscape: () => void,
) {
  const onEscapeRef = useRef(onEscape);
  onEscapeRef.current = onEscape;

  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    initialRef.current?.focus();

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onEscapeRef.current();
        return;
      }
      if (event.key !== 'Tab') return;
      const stops = Array.from(
        dialogRef.current?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? [],
      );
      if (stops.length === 0) {
        // Every button is off while an action runs: Tab still stays inside.
        event.preventDefault();
        return;
      }
      const first = stops[0];
      const last = stops[stops.length - 1];
      const active = document.activeElement;
      const outside = !dialogRef.current?.contains(active);
      // A title given the focus comes before the first stop.
      const beforeFirst =
        !!active &&
        (first.compareDocumentPosition(active) &
          Node.DOCUMENT_POSITION_PRECEDING) !==
          0;
      if (event.shiftKey && (active === first || beforeFirst || outside)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (active === last || outside)) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      opener?.focus?.();
    };
  }, [dialogRef, initialRef]);
}
