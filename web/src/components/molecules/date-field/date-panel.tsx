import {
  type ReactNode,
  type RefObject,
  useEffect,
  useLayoutEffect,
  useRef,
} from 'react';

/** Gap between the anchor and the panel, and to the viewport's edges. */
const GAP = 4;
const EDGE = 8;

interface DatePanelProps {
  /** What the panel opens from: it is placed under it (above when there is
   * no room) and an outside press ignores it. */
  anchorRef: RefObject<HTMLElement | null>;
  /** Escape gives `true`: the focus goes back to the anchor. */
  onClose: (returnFocus: boolean) => void;
  label: string;
  children: ReactNode;
}

/**
 * The floating panel of a date field: a non-modal dialog next to its anchor.
 *
 * It renders in the top layer (`popover="manual"`) when the browser has it,
 * so the card menu's `overflow-hidden` and the agenda modal do not clip it;
 * it stays in the React tree and in the DOM where it is rendered, so the card
 * menu's outside-press check still sees it as inside. `manual`, not `auto`:
 * dismissal stays here. Escape is caught in the capture phase and stopped, so
 * it closes the panel alone, not the menu or the modal around it.
 */
export const DatePanel = ({
  anchorRef,
  onClose,
  label,
  children,
}: DatePanelProps) => {
  const panelRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useLayoutEffect(() => {
    const panel = panelRef.current;
    const anchor = anchorRef.current;
    if (!panel || !anchor) return;
    // Missing in jsdom and old browsers: the panel is then only fixed.
    if (typeof panel.showPopover === 'function') panel.showPopover();
    const place = () => {
      const rect = anchor.getBoundingClientRect();
      const { innerWidth, innerHeight } = window;
      const below = rect.bottom + GAP;
      const top =
        below + panel.offsetHeight > innerHeight - EDGE &&
        rect.top - GAP - panel.offsetHeight > EDGE
          ? rect.top - GAP - panel.offsetHeight
          : below;
      const left = Math.max(
        EDGE,
        Math.min(rect.left, innerWidth - EDGE - panel.offsetWidth),
      );
      panel.style.top = `${top}px`;
      panel.style.left = `${left}px`;
    };
    place();
    // Capture: a modal's own scroll does not bubble to window.
    window.addEventListener('scroll', place, true);
    window.addEventListener('resize', place);
    // An error line under the field, or a calendar of six weeks instead of
    // five, changes a size without any scroll or resize.
    const observer =
      typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(place);
    observer?.observe(panel);
    observer?.observe(anchor);
    return () => {
      window.removeEventListener('scroll', place, true);
      window.removeEventListener('resize', place);
      observer?.disconnect();
    };
  }, [anchorRef]);

  // Not `useDismiss`: it hears Escape in the bubble phase without stopping
  // it, so the card menu or the event modal around the panel would close too.
  // The outside press uses `composedPath()` on `pointerdown`, as the card
  // menu does.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      // An IME uses Escape to cancel its composition.
      if (event.key !== 'Escape' || event.isComposing) return;
      event.preventDefault();
      event.stopPropagation();
      closeRef.current(true);
    };
    const onPointerDown = (event: PointerEvent) => {
      const path = event.composedPath();
      if (panelRef.current && path.includes(panelRef.current)) return;
      if (anchorRef.current && path.includes(anchorRef.current)) return;
      closeRef.current(false);
    };
    window.addEventListener('keydown', onKeyDown, true);
    document.addEventListener('pointerdown', onPointerDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
      document.removeEventListener('pointerdown', onPointerDown);
    };
  }, [anchorRef]);

  return (
    <div
      ref={panelRef}
      role="dialog"
      aria-label={label}
      popover="manual"
      // Tab out of the panel (and not back to its anchor) closes it.
      onBlur={(event) => {
        const next = event.relatedTarget as Node | null;
        if (!next) return;
        if (panelRef.current?.contains(next)) return;
        if (anchorRef.current?.contains(next)) return;
        onClose(false);
      }}
      className="bg-background text-text border-border-strong rounded-card fixed inset-auto z-50 m-0 w-74 max-w-[calc(100vw-1rem)] border p-3"
    >
      {children}
    </div>
  );
};
