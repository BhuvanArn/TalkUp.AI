import { useCalendarStore } from '@/stores/useCalendarStore';
import { act, renderHook } from '@testing-library/react';
import { addDays } from 'date-fns';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { useAgendaEvents } from './useAgendaEvents';
import { useCalendarTable } from './useCalendarTable';

vi.mock('@/stores/useCalendarStore', () => ({
  useCalendarStore: vi.fn(),
}));

vi.mock('./useAgendaEvents', () => ({ useAgendaEvents: vi.fn(() => []) }));
const navigate = vi.hoisted(() => vi.fn());
vi.mock('@tanstack/react-router', () => ({ useNavigate: () => navigate }));

describe('useCalendarTable', () => {
  const mockUpdateEvent = vi.fn();
  const mockOpenModalForCreation = vi.fn();
  const mockOpenModalForEdit = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    (useCalendarStore as any).mockReturnValue({
      currentDate: new Date(2025, 10, 17),
      weekStart: new Date(2025, 10, 17),
      calendarViewMode: 'week',
      updateEvent: mockUpdateEvent,
      openModalForCreation: mockOpenModalForCreation,
      openModalForEdit: mockOpenModalForEdit,
      setCalendarViewMode: vi.fn(),
      setCurrentDate: vi.fn(),
      fetchEvents: vi.fn(),
    });
  });

  it('should handle event drop (move)', async () => {
    const { result } = renderHook(() => useCalendarTable());
    const event = { id: '1', title: 'Test' } as any;
    const start = new Date('2025-11-17T10:00:00');
    const end = new Date('2025-11-17T11:00:00');

    await act(async () => {
      await result.current.onEventDrop({ event, start, end, isAllDay: false });
    });

    expect(mockUpdateEvent).toHaveBeenCalledWith('1', {
      start_at: start.toISOString(),
      end_at: end.toISOString(),
      all_day: false,
    });
  });

  it('takes the all-day mark off an event dropped on the hours', async () => {
    const { result } = renderHook(() => useCalendarTable());
    const event = { id: '1', title: 'Test', all_day: true } as any;
    const start = new Date('2025-11-17T10:00:00');
    const end = new Date('2025-11-17T11:00:00');

    await act(async () => {
      await result.current.onEventDrop({ event, start, end });
    });

    expect(mockUpdateEvent.mock.calls[0][1]).toMatchObject({ all_day: false });
  });

  it('should prevent drop across multiple days', async () => {
    const { result } = renderHook(() => useCalendarTable());
    const event = { id: '1', title: 'Test' } as any;
    const start = new Date('2025-11-17T10:00:00');
    const end = new Date('2025-11-18T11:00:00'); // Next day

    await act(async () => {
      await result.current.onEventDrop({ event, start, end, isAllDay: false });
    });

    expect(mockUpdateEvent).not.toHaveBeenCalled();
  });

  it('should handle slot selection', () => {
    const { result } = renderHook(() => useCalendarTable());
    const start = new Date('2025-11-17T10:00:00');
    const end = new Date('2025-11-17T11:00:00');

    act(() => {
      result.current.handleSelectSlot({ start, end } as any);
    });

    expect(mockOpenModalForCreation).toHaveBeenCalledWith(start, end);
  });

  it('gives hours to a day picked in the whole-day row', () => {
    const { result } = renderHook(() => useCalendarTable());

    act(() => {
      result.current.handleSelectSlot({
        start: new Date(2025, 10, 18),
        end: new Date(2025, 10, 19),
      });
    });

    expect(mockOpenModalForCreation).toHaveBeenCalledWith(
      new Date(2025, 10, 18, 9),
      new Date(2025, 10, 18, 10),
    );
  });

  it('leaves whole days, interviews among them, where they are', () => {
    const { result } = renderHook(() => useCalendarTable());

    expect(result.current.isMovable({ allDay: true } as any)).toBe(false);
    expect(result.current.isMovable({ allDay: false } as any)).toBe(true);

    // An event with hours dropped on the whole-day row.
    act(() => {
      result.current.onEventDrop({
        event: { id: '1' } as any,
        start: new Date(2025, 10, 18),
        end: new Date(2025, 10, 18),
        isAllDay: true,
      });
    });
    expect(mockUpdateEvent).not.toHaveBeenCalled();
  });

  it('opens the application of an interview, the form of an event', () => {
    const { result } = renderHook(() => useCalendarTable());

    act(() => {
      result.current.handleSelectEvent({ id: 'i', applicationId: 'a1' } as any);
    });
    expect(navigate).toHaveBeenCalledWith({
      to: '/applications/$applicationId/roadmap',
      params: { applicationId: 'a1' },
    });
    expect(mockOpenModalForEdit).not.toHaveBeenCalled();

    const event = { id: 'e', user_id: 'u' } as any;
    act(() => {
      result.current.handleSelectEvent(event);
    });
    expect(mockOpenModalForEdit).toHaveBeenCalledWith(event);
  });

  it.each([
    ['week', new Date(2025, 10, 20), true],
    ['week', new Date(2025, 10, 24), false],
    ['day', new Date(2025, 10, 17), true],
    ['day', new Date(2025, 10, 20), false],
  ])('shows the whole-day row in the %s of %s: %s', (view, start, shows) => {
    (useCalendarStore as any).mockReturnValue({
      currentDate: new Date(2025, 10, 17),
      weekStart: new Date(2025, 10, 17),
      calendarViewMode: view,
    });
    vi.mocked(useAgendaEvents).mockReturnValue([
      { id: 'i', allDay: true, start, end: addDays(start, 1) } as any,
    ]);
    const { result } = renderHook(() => useCalendarTable());

    expect(result.current.hasWholeDays).toBe(shows);
  });

  it('starts the week on Monday in English too, as the title does', () => {
    const { result } = renderHook(() => useCalendarTable());

    expect(result.current.culture).toBe('en-US');
    expect(result.current.localizer.startOfWeek('en-US')).toBe(1);
  });
});
