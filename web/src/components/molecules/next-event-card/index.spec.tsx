import { useAgendaEvents } from '@/hooks/calendar/useAgendaEvents';
import { useCalendarStore } from '@/stores/useCalendarStore';
import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import NextEventCard from './index';

const navigate = vi.hoisted(() => vi.fn());
vi.mock('@tanstack/react-router', () => ({ useNavigate: () => navigate }));
vi.mock('@/hooks/calendar/useAgendaEvents', () => ({
  useAgendaEvents: vi.fn(() => []),
}));
vi.mock('@/services/agenda/http', () => ({ getEvents: async () => [] }));

const event = (over: object) =>
  [{ id: 'e1', title: 'Coaching', user_id: 'u1', ...over }] as never;

describe('NextEventCard', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 23, 10) });
    useCalendarStore.setState({ hasLoaded: true });
  });
  afterEach(() => vi.useRealTimers());

  it.each([
    [new Date(2026, 11, 23, 18), 'Today, 18:00 to 19:00'],
    [new Date(2026, 11, 24, 18), 'Tomorrow, 18:00 to 19:00'],
    [new Date(2027, 1, 2, 18), 'Tuesday, February 2, 18:00 to 19:00'],
  ])('says when it is', (start, text) => {
    const end = new Date(start);
    end.setHours(19);
    vi.mocked(useAgendaEvents).mockReturnValue(event({ start, end }));
    render(<NextEventCard />);

    expect(screen.getByText(text)).toBeInTheDocument();
  });

  it('shows the event in the agenda, however far', () => {
    const start = new Date(2027, 1, 2, 18);
    vi.mocked(useAgendaEvents).mockReturnValue(
      event({ start, end: new Date(2027, 1, 2, 19) }),
    );
    render(<NextEventCard />);

    fireEvent.click(screen.getByRole('button', { name: 'Show in the agenda' }));

    expect(useCalendarStore.getState()).toMatchObject({
      revealedId: 'e1',
      currentDate: start,
    });
  });

  it('leads an interview to its application, and gives it no hour', () => {
    vi.mocked(useAgendaEvents).mockReturnValue(
      event({
        title: 'Interview · Qonto',
        applicationId: 'a1',
        allDay: true,
        start: new Date(2026, 11, 26),
        end: new Date(2026, 11, 27),
      }),
    );
    render(<NextEventCard />);

    expect(screen.getByText('Saturday, December 26')).toBeInTheDocument();
    fireEvent.click(
      screen.getByRole('button', { name: 'Prepare for the interview' }),
    );
    expect(navigate).toHaveBeenCalledWith({
      to: '/applications/$applicationId/roadmap',
      params: { applicationId: 'a1' },
    });
  });

  it('says there is nothing only once it knows', () => {
    vi.mocked(useAgendaEvents).mockReturnValue([]);
    useCalendarStore.setState({ hasLoaded: false });
    const { container, unmount } = render(<NextEventCard />);
    expect(container).toBeEmptyDOMElement();
    unmount();

    useCalendarStore.setState({ hasLoaded: true });
    render(<NextEventCard />);
    expect(screen.getByText(/^No upcoming events?/)).toBeInTheDocument();
  });
});
