import { useCalendarStore } from '@/stores/useCalendarStore';
import { act, render, screen } from '@testing-library/react';
import { useRef } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { eventClass, useRevealEvent } from './useRevealEvent';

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
  afterEach(() => useCalendarStore.setState({ events: [], revealedId: null }));

  it('brings the event into view, focused, once it is there', () => {
    const scrollIntoView = vi.spyOn(Element.prototype, 'scrollIntoView');
    useCalendarStore.setState({ revealedId: 'e1' });
    render(<Events />);
    expect(scrollIntoView).not.toHaveBeenCalled();

    const events = [{ id: 'e0' }, { id: 'e1' }] as never[];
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
      events: [{ id: 'day', allDay: true }] as never[],
    });
    render(<Events />);

    expect(screen.getByRole('button', { name: 'day' })).toHaveFocus();
  });
});
