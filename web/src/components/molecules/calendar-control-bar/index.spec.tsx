import { changeLanguage } from '@/i18n';
import { useCalendarStore } from '@/stores/useCalendarStore';
import { act, fireEvent, render, screen } from '@testing-library/react';
import i18next from 'i18next';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import CalendarControlBar from './index';

const phone = vi.hoisted(() => ({ is: false }));
vi.mock('@/hooks/ui/useMediaQuery', () => ({
  PHONE_QUERY: '',
  useMediaQuery: () => phone.is,
}));
vi.mock('@/hooks/calendar/useAgendaEvents', () => ({
  useAgendaEvents: () => [],
}));
vi.mock('@/services/agenda/http', () => ({ getEvents: async () => [] }));

const NOW = new Date(2026, 11, 23, 14, 10);
const press = (name: string) =>
  fireEvent.click(screen.getByRole('button', { name }));
const period = () => screen.getByRole('heading', { level: 2 }).textContent;

describe('CalendarControlBar', () => {
  beforeEach(() => {
    phone.is = false;
    vi.useFakeTimers({ toFake: ['Date'], now: NOW });
    useCalendarStore.setState({
      currentDate: NOW,
      weekStart: new Date(2026, 11, 21),
      calendarViewMode: 'week',
      calendarLayoutMode: 'table',
    });
  });
  afterEach(async () => {
    vi.useRealTimers();
    useCalendarStore.getState().closeModal();
    await act(() => i18next.changeLanguage('en'));
    localStorage.clear();
  });

  it('moves by a week and comes back to today', () => {
    render(<CalendarControlBar />);
    expect(period()).toMatch(/^December 21\D+27, 2026$/);
    expect(screen.getByRole('button', { name: 'Today' })).toBeDisabled();

    press('Next week');
    expect(period()).toMatch(/^December 28, 2026\D+January 3, 2027$/);

    press('Previous week');
    press('Previous week');
    expect(period()).toMatch(/^December 14\D+20, 2026$/);

    press('Today');
    expect(period()).toMatch(/^December 21\D+27, 2026$/);
  });

  it('moves by a day in the day view', () => {
    render(<CalendarControlBar />);
    press('Day');
    press('Next day');
    expect(period()).toBe('Thursday, December 24, 2026');
  });

  it('names the period in French', async () => {
    await act(() => changeLanguage('fr'));
    render(<CalendarControlBar />);
    expect(period()).toMatch(/^21\D+27 décembre 2026$/);
  });

  it.each([
    ['the next hour today', NOW, new Date(2026, 11, 23, 15)],
    [
      'today when a day of this week gone by is selected',
      new Date(2026, 11, 21),
      new Date(2026, 11, 23, 15),
    ],
    ['the day picked', new Date(2026, 11, 26), new Date(2026, 11, 26, 9)],
    ['a week gone by', new Date(2026, 11, 14), new Date(2026, 11, 14, 9)],
  ])('creates an event on %s', (_, currentDate, start) => {
    useCalendarStore.setState({ currentDate });
    render(<CalendarControlBar />);
    press('Create Event');

    expect(useCalendarStore.getState()).toMatchObject({
      isModalOpen: true,
      modalInitialDate: start,
    });
  });

  it('unfolds the month from the period on a phone, without the views', () => {
    phone.is = true;
    render(<CalendarControlBar />);
    expect(screen.queryByRole('button', { name: 'List' })).toBeNull();

    const toggle = screen.getByRole('button', { name: /^Dec 21/ });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(toggle);
    press('Next month');
    press('Tuesday, January 12');

    expect(period()).toMatch(/^Jan 11\D+17, 2027$/);
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('button', { name: 'Next month' })).toBeNull();
  });
});
