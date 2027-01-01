import { useCalendarStore } from '@/stores/useCalendarStore';
import { act, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import CalendarContainer from './index';

const phone = vi.hoisted(() => ({ is: false }));
vi.mock('@/hooks/ui/useMediaQuery', () => ({
  PHONE_QUERY: '',
  useMediaQuery: () => phone.is,
}));
vi.mock('../calendar-table', () => ({ default: () => <div>hours</div> }));
vi.mock('../calendar-list', () => ({ default: () => <div>list</div> }));
vi.mock('../event-modal', () => ({ default: () => <div>form</div> }));

describe('CalendarContainer', () => {
  beforeEach(() => {
    phone.is = false;
    useCalendarStore.setState({
      events: [],
      revealedId: null,
      calendarLayoutMode: 'table',
    });
  });

  it('shows the layout chosen, and the form', () => {
    render(<CalendarContainer />);
    expect(screen.getByText('hours')).toBeInTheDocument();
    expect(screen.queryByText('list')).toBeNull();
    expect(screen.getByText('form')).toBeInTheDocument();

    act(() => useCalendarStore.setState({ calendarLayoutMode: 'list' }));
    expect(screen.getByText('list')).toBeInTheDocument();
    expect(screen.queryByText('hours')).toBeNull();
  });

  it('is always a list on a phone', () => {
    phone.is = true;
    render(<CalendarContainer />);
    expect(screen.getByText('list')).toBeInTheDocument();
  });

  it('says which event it moved to', () => {
    render(<CalendarContainer />);
    expect(screen.getByRole('status')).toBeEmptyDOMElement();

    act(() =>
      useCalendarStore.setState({
        events: [
          { id: 'e1', title: 'Coaching', start: new Date(2027, 0, 12, 9) },
        ] as never,
        revealedId: 'e1',
      }),
    );
    expect(screen.getByRole('status')).toHaveTextContent(
      /^Showing Coaching, Tuesday, January 12\D+09:00$/,
    );

    // A whole day has no hour to say.
    act(() =>
      useCalendarStore.setState({
        events: [
          {
            id: 'e1',
            title: 'Job fair',
            allDay: true,
            start: new Date(2027, 0, 12),
          },
        ] as never,
      }),
    );
    expect(screen.getByRole('status')).toHaveTextContent(
      /^Showing Job fair, Tuesday, January 12$/,
    );
  });
});
