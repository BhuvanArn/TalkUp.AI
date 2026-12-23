import { useCalendarStore } from '@/stores/useCalendarStore';
import { act, render, screen } from '@testing-library/react';
import { useRef } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { eventClass, useRevealEvent } from './useRevealEvent';

const DAY = new Date(2027, 0, 12);
const event = (id: string, over: object = {}) =>
  ({ id, start: DAY, end: DAY, ...over }) as never;

const Events = () => {
  const box = useRef<HTMLDivElement>(null);
  const { events } = useCalendarStore();
  useRevealEvent(box);
  return (
    <div ref={box}>
      {events.map(({ id, allDay }) =>
        allDay ? (
          // The library's row above the hours.
          <div key={id} className={eventClass(id)}>
            <button type="button">{id}</button>
          </div>
        ) : (
          <button key={id} type="button" className={eventClass(id)}>
            {id}
          </button>
        ),
      )}
    </div>
  );
};

describe('useRevealEvent', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(Element.prototype, 'scrollIntoView').mockClear();
    useCalendarStore.setState({
      currentDate: DAY,
      hasLoaded: true,
      isLoading: false,
      error: null,
    });
  });
  afterEach(() => {
    vi.useRealTimers();
    useCalendarStore.setState({
      events: [],
      revealedId: null,
      isModalOpen: false,
    });
  });

  it('brings the event into view, focused, once it is there', () => {
    const scrollIntoView = vi.spyOn(Element.prototype, 'scrollIntoView');
    useCalendarStore.setState({ revealedId: 'e1' });
    render(<Events />);
    expect(scrollIntoView).not.toHaveBeenCalled();

    const events = [event('e0'), event('e1')];
    act(() => useCalendarStore.setState({ events }));
    expect(screen.getByRole('button', { name: 'e1' })).toHaveFocus();
    expect(scrollIntoView).toHaveBeenCalledTimes(1);

    // The person moves on: another read does not take them back.
    screen.getByRole('button', { name: 'e0' }).focus();
    act(() => useCalendarStore.setState({ events: [...events] }));
    expect(screen.getByRole('button', { name: 'e0' })).toHaveFocus();
  });

  it('gives the focus to the button of an event above the hours', () => {
    useCalendarStore.setState({
      revealedId: 'day',
      events: [event('day', { allDay: true })],
    });
    render(<Events />);

    expect(screen.getByRole('button', { name: 'day' })).toHaveFocus();
  });

  it('does not take the focus out of a form opened since', () => {
    useCalendarStore.setState({ revealedId: 'e1', isModalOpen: true });
    render(<Events />);
    act(() => useCalendarStore.setState({ events: [event('e1')] }));

    expect(screen.getByRole('button', { name: 'e1' })).not.toHaveFocus();
    act(() => void vi.advanceTimersByTime(4000));
    expect(useCalendarStore.getState().revealedId).toBeNull();
  });

  it('comes back to it after the first read, which moves the hours', () => {
    const scrollIntoView = vi.spyOn(Element.prototype, 'scrollIntoView');
    useCalendarStore.setState({
      revealedId: 'e1',
      events: [event('e1')],
      hasLoaded: false,
    });
    render(<Events />);
    act(() => useCalendarStore.setState({ hasLoaded: true }));

    expect(scrollIntoView).toHaveBeenCalledTimes(2);
  });

  it('forgets it once its edge has faded', () => {
    useCalendarStore.setState({ revealedId: 'e1', events: [event('e1')] });
    render(<Events />);
    act(() => void vi.advanceTimersByTime(3999));
    expect(useCalendarStore.getState().revealedId).toBe('e1');

    act(() => void vi.advanceTimersByTime(1));
    expect(useCalendarStore.getState().revealedId).toBeNull();
  });

  it('does not follow an event to where it was before the read on its way', () => {
    const old = new Date(2027, 0, 5, 9);
    useCalendarStore.setState({
      revealedId: 'e1',
      isLoading: true,
      events: [event('e1', { start: old, end: old })],
    });
    render(<Events />);

    expect(useCalendarStore.getState().currentDate).toBe(DAY);
  });

  it('follows an event moved to another day since it was asked for', () => {
    const start = new Date(2027, 1, 3, 9);
    useCalendarStore.setState({ revealedId: 'e1' });
    render(<Events />);
    act(() =>
      useCalendarStore.setState({
        events: [event('e1', { start, end: start })],
      }),
    );

    expect(useCalendarStore.getState()).toMatchObject({
      revealedId: 'e1',
      currentDate: start,
    });
  });
});
