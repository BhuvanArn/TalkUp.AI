import { changeLanguage } from '@/i18n';
import {
  type CalendarEvent,
  useCalendarStore,
} from '@/stores/useCalendarStore';
import { act, renderHook } from '@testing-library/react';
import i18next from 'i18next';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useAgendaEvents } from './useAgendaEvents';
import { useMiniCalendar } from './useMiniCalendar';

vi.mock('@/stores/useCalendarStore', () => ({
  useCalendarStore: vi.fn(),
}));

vi.mock('./useAgendaEvents', () => ({ useAgendaEvents: vi.fn(() => []) }));

describe('useMiniCalendar', () => {
  const mockSetCurrentDate = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    (useCalendarStore as any).mockReturnValue({
      currentDate: new Date('2025-11-17'),
      weekStart: new Date(2025, 10, 17),
      setCurrentDate: mockSetCurrentDate,
    });
  });

  afterEach(async () => {
    await act(() => i18next.changeLanguage('en'));
    localStorage.clear();
  });

  it('labels the weekdays Monday first', () => {
    const { result } = renderHook(() => useMiniCalendar());

    expect(result.current.daysOfWeek).toEqual([
      'Mon',
      'Tue',
      'Wed',
      'Thu',
      'Fri',
      'Sat',
      'Sun',
    ]);
  });

  it('labels the month and the weekdays in French', async () => {
    (useCalendarStore as any).mockReturnValue({
      currentDate: new Date(2026, 6, 15),
    });
    await act(() => changeLanguage('fr'));
    const { result } = renderHook(() => useMiniCalendar());

    expect(result.current.monthYear).toBe('juillet 2026');
    expect(result.current.daysOfWeek[0]).toBe('lun.');
    expect(result.current.daysOfWeek[6]).toBe('dim.');
  });

  it('should initialize correctly', () => {
    const { result } = renderHook(() => useMiniCalendar());

    expect(result.current.days).toHaveLength(42);
    expect(result.current.daysOfWeek).toHaveLength(7);
  });

  it('should navigate months', () => {
    const { result } = renderHook(() => useMiniCalendar());
    const initialMonth = result.current.monthYear;

    act(() => {
      result.current.handleNextMonth();
    });
    expect(result.current.monthYear).not.toBe(initialMonth);

    act(() => {
      result.current.handlePrevMonth();
    });
    expect(result.current.monthYear).toBe(initialMonth);
  });

  it('returns to the starting month when navigating from a month-end date', () => {
    // May 31: Date.setMonth(+1) overflows past the 30-day June and lands in
    // July, so a naive prev-month would not return to May.
    (useCalendarStore as any).mockReturnValue({
      currentDate: new Date('2026-05-31T12:00:00'),
    });

    const { result } = renderHook(() => useMiniCalendar());
    expect(result.current.monthYear).toBe('May 2026');

    act(() => {
      result.current.handleNextMonth();
    });
    expect(result.current.monthYear).toBe('June 2026');

    act(() => {
      result.current.handlePrevMonth();
    });
    expect(result.current.monthYear).toBe('May 2026');
  });

  it('follows the day on screen into another month', () => {
    const { result, rerender } = renderHook(() => useMiniCalendar());
    expect(result.current.monthYear).toBe('November 2025');

    (useCalendarStore as any).mockReturnValue({
      currentDate: new Date(2026, 0, 12),
    });
    rerender();

    expect(result.current.monthYear).toBe('January 2026');
  });

  it('counts what a day holds', () => {
    vi.mocked(useAgendaEvents).mockReturnValue([
      { start: new Date(2025, 10, 18, 9), end: new Date(2025, 10, 18, 10) },
      {
        start: new Date(2025, 10, 18),
        end: new Date(2025, 10, 19),
        allDay: true,
      },
    ] as CalendarEvent[]);
    const { result } = renderHook(() => useMiniCalendar());

    expect(result.current.countEvents(new Date(2025, 10, 18))).toBe(2);
    expect(result.current.countEvents(new Date(2025, 10, 19))).toBe(0);
  });

  it('should handle day click', () => {
    const { result } = renderHook(() => useMiniCalendar());
    const day = result.current.days[10]; // Pick a day

    act(() => {
      result.current.handleDayClick(day);
    });

    expect(mockSetCurrentDate).toHaveBeenCalledWith(day.fullDate);
  });
});
