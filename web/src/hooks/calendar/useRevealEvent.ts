import { useCalendarStore } from '@/stores/useCalendarStore';
import { type RefObject, useEffect } from 'react';

/** Class an event's element carries, so that `useRevealEvent` finds it. */
export const eventClass = (id: string) => `agenda-event-${id}`;

/**
 * Brings the event just saved into view and gives it the focus the form had,
 * once it is on screen: it may be weeks away from what was shown.
 */
export const useRevealEvent = (container: RefObject<HTMLElement | null>) => {
  const { revealedId, events, currentDate } = useCalendarStore();

  // Not at every change of `events`: the person may have scrolled since. Only
  // once this one is there.
  const isLoaded = events.some((event) => event.id === revealedId);

  useEffect(() => {
    if (!revealedId) return;
    const element = container.current?.getElementsByClassName(
      eventClass(revealedId),
    )[0] as HTMLElement | undefined;
    element?.scrollIntoView({ block: 'center', inline: 'nearest' });
    // Above the hours, the button is inside.
    (element?.querySelector('button') ?? element)?.focus({
      preventScroll: true,
    });
  }, [container, revealedId, currentDate, isLoaded]);
};
