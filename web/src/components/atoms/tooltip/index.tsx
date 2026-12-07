import { useEffect, useId, useRef, useState } from 'react';
import type { FocusEvent, MouseEvent, ReactNode } from 'react';
import { createPortal } from 'react-dom';

/** Wait before a hover opens the tooltip, so sweeping the pointer across a
 * table does not flash one per cell. Keyboard focus opens it at once. */
const HOVER_DELAY_MS = 300;
/** Grace period to move the pointer from the trigger onto the tooltip. */
const LEAVE_DELAY_MS = 100;
const GAP_PX = 6;
// Inverted in both themes: `white` flips to the page navy under .dark, which is
// the point here (light tooltip on dark pages). No inverse-text token exists.
const TOOLTIP_CLASS =
  'bg-text text-white text-body-s rounded-button fixed z-50 max-w-60 px-3 py-2'; // design-ok: inverted tooltip, white flips with the theme on purpose
/** Below this distance to the top of the viewport, open below the trigger. */
const MIN_SPACE_ABOVE_PX = 80;

/** Props to spread on the element that triggers the tooltip. */
export interface TooltipTriggerProps {
  'aria-describedby': string;
  onMouseEnter: (event: MouseEvent<HTMLElement>) => void;
  onMouseLeave: () => void;
  onFocus: (event: FocusEvent<HTMLElement>) => void;
  onBlur: () => void;
}

interface TooltipProps {
  /** The text shown, also the trigger's accessible description. */
  content: ReactNode;
  /** Renders the trigger with the props it must spread. */
  children: (trigger: TooltipTriggerProps) => ReactNode;
}

/**
 * Short explanation shown on hover (after 300 ms) and on keyboard focus (at
 * once), closed by Escape, on blur or when the page scrolls. It stays open
 * while the pointer is over it (WCAG 1.4.13). Rendered in a portal with fixed
 * positioning so a scrolling container (the table) cannot clip it; it sits
 * above the trigger, right-aligned, or below it near the top of the viewport.
 * Colours are inverted in both themes: the text colour as background, the
 * page colour as text.
 */
export const Tooltip = ({ content, children }: TooltipProps) => {
  const id = useId();
  const [rect, setRect] = useState<DOMRect | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const clear = () => clearTimeout(timer.current);
  const open = (element: HTMLElement, delay: number) => {
    clear();
    timer.current = setTimeout(
      () => setRect(element.getBoundingClientRect()),
      delay,
    );
  };
  const close = (delay = 0) => {
    clear();
    if (delay === 0) setRect(null);
    else timer.current = setTimeout(() => setRect(null), delay);
  };

  useEffect(() => clear, []);

  useEffect(() => {
    if (!rect) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setRect(null);
    };
    const onMove = () => setRect(null);
    document.addEventListener('keydown', onKey);
    window.addEventListener('scroll', onMove, true);
    window.addEventListener('resize', onMove);
    return () => {
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('scroll', onMove, true);
      window.removeEventListener('resize', onMove);
    };
  }, [rect]);

  const trigger: TooltipTriggerProps = {
    'aria-describedby': id,
    onMouseEnter: (event) => open(event.currentTarget, HOVER_DELAY_MS),
    onMouseLeave: () => close(LEAVE_DELAY_MS),
    onFocus: (event) => open(event.currentTarget, 0),
    onBlur: () => close(),
  };

  const below = rect !== null && rect.top < MIN_SPACE_ABOVE_PX;
  const position = rect
    ? {
        right: Math.max(8, window.innerWidth - rect.right),
        ...(below
          ? { top: rect.bottom + GAP_PX }
          : { bottom: window.innerHeight - rect.top + GAP_PX }),
      }
    : undefined;

  return (
    <>
      {children(trigger)}
      {createPortal(
        // Always in the DOM so aria-describedby resolves even while hidden.
        <div
          id={id}
          role="tooltip"
          hidden={!rect}
          style={position}
          onMouseEnter={clear}
          onMouseLeave={() => close()}
          className={TOOLTIP_CLASS}
        >
          {content}
        </div>,
        document.body,
      )}
    </>
  );
};

export default Tooltip;
