import { useCalendarStore } from '@/stores/useCalendarStore';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { addDays, setHours, startOfToday } from 'date-fns';
import { afterEach, describe, expect, it, vi } from 'vitest';

import CalendarTable from './index';

const navigate = vi.hoisted(() => vi.fn());
vi.mock('@tanstack/react-router', () => ({ useNavigate: () => navigate }));
const today = startOfToday();
vi.mock('@/services/applications/hooks', () => ({
  useApplications: () => ({
    data: [
      {
        applicationId: 'a1',
        companyName: 'Qonto',
        interviewAt: new Date().toISOString(),
        status: 'interview',
      },
    ],
  }),
}));

/** With the real library: it has its own handling of the keyboard. */
describe('CalendarTable, from the keyboard', () => {
  afterEach(() => {
    useCalendarStore.getState().reset();
    navigate.mockReset();
  });

  it.each(['Enter', ' '])('opens an event with "%s", once', (key) => {
    const openModalForEdit = vi.fn();
    const event = {
      id: 'e1',
      title: 'Coaching',
      user_id: 'u1',
      start: setHours(today, 10),
      end: setHours(today, 11),
    } as never;
    useCalendarStore.setState({ events: [event], openModalForEdit });
    render(<CalendarTable />);
    const box = screen.getByText('Coaching').closest('.rbc-event')!;

    expect(box).toHaveAttribute('tabindex', '0');
    fireEvent.keyDown(box, { key });
    expect(openModalForEdit).toHaveBeenCalledTimes(1);
    expect(openModalForEdit).toHaveBeenCalledWith(event);
  });

  it.each(['{Enter}', ' '])(
    'opens the application of an interview with "%s", once',
    async (key) => {
      render(<CalendarTable />);
      screen.getByRole('button', { name: 'Interview · Qonto' }).focus();
      await userEvent.keyboard(key);

      expect(navigate).toHaveBeenCalledTimes(1);
    },
  );

  it('shows above the hours an event that lasts until the next day', () => {
    useCalendarStore.setState({
      calendarViewMode: 'day',
      events: [
        {
          id: 'e1',
          title: 'Night train',
          start: setHours(today, 22),
          end: setHours(addDays(today, 1), 6),
        } as never,
      ],
    });
    render(<CalendarTable />);

    expect(
      screen
        .getByRole('button', { name: '22:00 Night train' })
        .closest('.rbc-allday-cell'),
    ).not.toBeNull();
  });
});
