import {
  type CalendarEvent,
  useCalendarStore,
} from '@/stores/useCalendarStore';
import useTaliChangesStore from '@/stores/useTaliChangesStore';
import { EVENT_COLORS } from '@/utils/eventColors';
import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import CalendarTableEventItem from './CalendarTableEventItem';

const event = (over: Partial<CalendarEvent> = {}): CalendarEvent => ({
  id: 'e1',
  event_id: 'e1',
  title: 'Interview',
  start: new Date(2025, 11, 2, 9, 5),
  end: new Date(2025, 11, 2, 10, 15),
  user_id: 'u1',
  created_at: '',
  updated_at: '',
  ...over,
});

describe('CalendarTableEventItem', () => {
  afterEach(() => {
    useTaliChangesStore.setState({ live: {} });
    useCalendarStore.setState({ revealedId: null });
  });

  it.each(['purple', EVENT_COLORS.purple.hex])(
    'wears its colour, named %s',
    (color) => {
      const { container } = render(
        <CalendarTableEventItem event={event({ color })} />,
      );

      const root = container.firstChild as HTMLElement;
      expect(root).toHaveStyle(`background: ${EVENT_COLORS.purple.background}`);
      expect(root).toHaveStyle(
        `border-top: 2px solid ${EVENT_COLORS.purple.border}`,
      );
    },
  );

  it('shows its title, hours and description', () => {
    render(
      <CalendarTableEventItem event={event({ description: 'Amazon Web' })} />,
    );

    expect(screen.getByText('Interview')).toBeInTheDocument();
    expect(screen.getByText('09:05 to 10:15')).toBeInTheDocument();
    expect(screen.getByText('Amazon Web')).toBeInTheDocument();
  });

  it('gives a whole day its title alone', () => {
    const { container } = render(
      <CalendarTableEventItem
        event={event({ allDay: true, applicationId: 'a1' })}
      />,
    );

    // Within reach of the keyboard, which the library's row is not.
    expect(screen.getByRole('button', { name: 'Interview' })).toBeVisible();
    expect(container.firstChild).toHaveClass('bg-accent');
  });

  it('says when an event that goes past midnight starts, above the hours', () => {
    render(
      <CalendarTableEventItem
        event={event({
          start: new Date(2025, 11, 2, 23),
          end: new Date(2025, 11, 3),
        })}
      />,
    );

    expect(
      screen.getByRole('button', { name: '23:00 Interview' }),
    ).toBeVisible();
  });

  it('says until when, on the days after the one it starts', () => {
    render(
      <CalendarTableEventItem
        event={event({
          start: new Date(2025, 11, 2, 22),
          end: new Date(2025, 11, 3, 2),
        })}
        continuesPrior
      />,
    );

    expect(
      screen.getByRole('button', { name: 'Until 02:00 Interview' }),
    ).toBeVisible();
  });

  it('is marked when the form just saved it', () => {
    useCalendarStore.setState({ revealedId: 'e1' });
    const { container } = render(<CalendarTableEventItem event={event()} />);

    expect(container.firstChild).toHaveClass('agenda-revealed');
  });

  it('shows the title before the Tali tag, for a short event to name itself', () => {
    useTaliChangesStore.setState({ live: { 'agenda_event:e1': 'created' } });
    render(<CalendarTableEventItem event={event()} />);

    const tag = screen.getByText('Added by Tali');
    expect(
      screen.getByText('Interview').compareDocumentPosition(tag) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });
});
