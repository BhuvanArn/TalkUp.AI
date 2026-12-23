import { useCalendarStore } from '@/stores/useCalendarStore';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import CalendarListDayGroup from './CalendarListDayGroup';
import type { CalendarListDayData, ListEventItem } from './types';

const item = (id: string, over: object = {}): ListEventItem => ({
  title: id,
  subtitle: '',
  color: 'blue',
  startTime: '09:00',
  endTime: '10:00',
  originalEvent: { id, user_id: 'u1', ...over } as never,
});

const day = (events: ListEventItem[] = []): CalendarListDayData => ({
  dayName: 'Tuesday',
  date: 2,
  isToday: true,
  fullDate: new Date(2025, 11, 2),
  events,
});

const show = (props: Partial<Parameters<typeof CalendarListDayGroup>[0]>) => {
  const handlers = {
    onEventClick: vi.fn(),
    onCreateEvent: vi.fn(),
    onDayClick: vi.fn(),
  };
  render(<CalendarListDayGroup day={day()} {...handlers} {...props} />);
  return handlers;
};

describe('CalendarListDayGroup', () => {
  it('offers to add to a day, empty or not, without a hover', () => {
    const { onCreateEvent } = show({});

    fireEvent.click(
      screen.getByRole('button', {
        name: 'Add an event on Tuesday, December 2',
      }),
    );

    expect(onCreateEvent).toHaveBeenCalledWith(new Date(2025, 11, 2));
  });

  it('names the day in a button where it opens alone', () => {
    const { onDayClick } = show({});

    fireEvent.click(screen.getByRole('button', { name: /^2 ?Tuesday$/ }));

    expect(onDayClick).toHaveBeenCalledWith(new Date(2025, 11, 2));
    expect(screen.getByRole('heading', { level: 3 })).toHaveAttribute(
      'aria-current',
      'date',
    );
  });

  it('only names the day on a phone', () => {
    show({ onDayClick: undefined });

    expect(screen.getByRole('heading', { level: 3 })).toHaveTextContent(
      'Tuesday',
    );
    expect(screen.getAllByRole('button')).toHaveLength(1);
  });

  it('opens the event clicked', () => {
    const events = [item('CV'), item('Coaching')];
    const { onEventClick } = show({ day: day(events) });

    fireEvent.click(screen.getByRole('button', { name: /Coaching/ }));

    expect(onEventClick).toHaveBeenCalledWith(events[1]);
  });

  it('dims an event still being created, marks the one just saved', () => {
    useCalendarStore.setState({ revealedId: 'Saved' });
    show({
      day: day([item('Pending', { user_id: 'temp-user' }), item('Saved')]),
    });

    expect(screen.getByRole('button', { name: /Pending/ })).toHaveClass(
      'opacity-60',
    );
    expect(screen.getByRole('button', { name: /Saved/ })).toHaveClass(
      'agenda-revealed',
    );
    useCalendarStore.setState({ revealedId: null });
  });
});
