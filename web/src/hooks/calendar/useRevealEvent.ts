import { useCalendarStore } from '@/stores/useCalendarStore';
import { isOnDay } from '@/utils/agenda-events';
import { type RefObject, useEffect } from 'react';

/** Class an event's element carries, so that `useRevealEvent` finds it. */
export const eventClass = (id: string) => `agenda-event-${id}`;

/** As long as its edge shows (`agenda-revealed`, calendar.css). */
const REVEALED_MS = 4000;

/**
 * Brings the event just saved into view and gives it the focus the form had,
 * once it is on screen: it may be weeks away from what was shown. Then forgets
 * it, or another layout, at another width, would take the person back to it.
 */
export const useRevealEvent = (container: RefObject<HTMLElement | null>) => {
  const { revealedId, events, currentDate, hasLoaded, isLoading, error } =
    useCalendarStore();

  // Not at every change of `events`: the person may have scrolled since. Only
  // once this one is there.
  const isLoaded = events.some((event) => event.id === revealedId);

  useEffect(() => {
    if (!revealedId) return;
    const element = container.current?.getElementsByClassName(
      eventClass(revealedId),
    )[0] as HTMLElement | undefined;
    if (!element) return;
    // A form opened since keeps its focus.
    if (!useCalendarStore.getState().isModalOpen) {
      element.scrollIntoView({ block: 'center', inline: 'nearest' });
      // Above the hours, the button is inside.
      (element.querySelector('button') ?? element).focus({
        preventScroll: true,
      });
    }
    if (!hasLoaded) return;
    const timer = setTimeout(
      () => useCalendarStore.setState({ revealedId: null }),
      REVEALED_MS,
    );
    return () => clearTimeout(timer);
    // `hasLoaded` moves the hours (`useOpeningHour`): again after it.
  }, [container, revealedId, currentDate, isLoaded, hasLoaded]);

  // It is not where it was said to be: moved since Tali's receipt. Once read
  // again only, since what is here may be older than the receipt.
  useEffect(() => {
    if (isLoading || error) return;
    const event = events.find(({ id }) => id === revealedId);
    if (event && !isOnDay(event, currentDate)) {
      useCalendarStore.getState().revealEvent(event);
    }
  }, [events, revealedId, currentDate, isLoading, error]);
};
