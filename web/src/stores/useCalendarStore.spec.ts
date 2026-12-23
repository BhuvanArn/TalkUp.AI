import * as api from '@/services/agenda/http';
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useCalendarStore } from './useCalendarStore';

// Mock the API module
vi.mock('@/services/agenda/http', () => ({
  getEvents: vi.fn(),
  createEvent: vi.fn(),
  updateEvent: vi.fn(),
  deleteEvent: vi.fn(),
}));

describe('useCalendarStore', () => {
  beforeEach(() => {
    useCalendarStore.setState({
      events: [],
      isLoading: false,
      error: null,
      isModalOpen: false,
      currentDate: new Date(),
    });
    vi.clearAllMocks();
  });

  it('should fetch events successfully', async () => {
    const mockEvents = [
      {
        event_id: '1',
        title: 'Test Event',
        start_at: '2023-10-01T10:00:00Z',
        end_at: '2023-10-01T11:00:00Z',
      },
    ];
    (api.getEvents as any).mockResolvedValue(mockEvents);

    const { result } = renderHook(() => useCalendarStore());

    await act(async () => {
      await result.current.fetchEvents();
    });

    expect(result.current.events).toHaveLength(1);
    expect(result.current.events[0].title).toBe('Test Event');
    expect(result.current.isLoading).toBe(false);
  });

  it('should handle fetch events error', async () => {
    (api.getEvents as any).mockRejectedValue(new Error('Network error'));
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    const { result } = renderHook(() => useCalendarStore());

    await act(async () => {
      await result.current.fetchEvents();
    });

    expect(result.current.error).toBe('agenda.errors.fetch');
    expect(result.current.isLoading).toBe(false);
    expect(consoleSpy).toHaveBeenCalledWith(
      'Failed to fetch events:',
      expect.any(Error),
    );

    consoleSpy.mockRestore();
  });

  it('should add an event optimistically and then confirm', async () => {
    const newEventDto = {
      title: 'New Event',
      start_at: '2023-10-02T10:00:00Z',
      end_at: '2023-10-02T11:00:00Z',
    };
    const createdEvent = {
      ...newEventDto,
      event_id: 'server-id',
      user_id: 'user1',
      created_at: '2023-10-02T10:00:00Z',
      updated_at: '2023-10-02T10:00:00Z',
    };

    (api.createEvent as any).mockResolvedValue(createdEvent);

    const { result } = renderHook(() => useCalendarStore());

    await act(async () => {
      await result.current.addEvent(newEventDto);
    });

    expect(result.current.events).toHaveLength(1);
    expect(result.current.events[0].id).toBe('server-id');
    expect(result.current.isModalOpen).toBe(false);
  });

  it('should delete an event', async () => {
    const initialEvent = {
      id: '1',
      event_id: '1',
      title: 'Event to delete',
      start: new Date(),
      end: new Date(),
    } as any;

    useCalendarStore.setState({ events: [initialEvent] });
    (api.deleteEvent as any).mockResolvedValue(undefined);

    const { result } = renderHook(() => useCalendarStore());

    await act(async () => {
      await result.current.deleteEvent('1');
    });

    expect(result.current.events).toHaveLength(0);
  });

  describe('where it looks', () => {
    beforeEach(() => {
      vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 23, 10) });
    });
    afterEach(() => vi.useRealTimers());

    const range = () => (api.getEvents as any).mock.calls.at(-1)[0];

    it('reads a year each side of today and the day on screen, wherever the person is', async () => {
      (api.getEvents as any).mockResolvedValue([]);
      const store = useCalendarStore.getState();

      store.setCurrentDate(new Date(2027, 2, 10));
      expect(range()).toEqual({
        start_at: new Date(2025, 11, 23).toISOString(),
        end_at: new Date(2028, 2, 10).toISOString(),
      });

      store.setCurrentDate(new Date(2026, 10, 11));
      expect(range()).toEqual({
        start_at: new Date(2025, 10, 11).toISOString(),
        end_at: new Date(2027, 11, 23).toISOString(),
      });
    });

    it('keeps the answer to the last week asked for', async () => {
      const answer: ((events: unknown[]) => void)[] = [];
      (api.getEvents as any).mockImplementation(
        () => new Promise((resolve) => answer.push(resolve)),
      );
      const event = (id: string) => ({
        event_id: id,
        title: id,
        start_at: '2026-12-23T10:00:00Z',
      });
      const { fetchEvents } = useCalendarStore.getState();
      const reads = [fetchEvents(), fetchEvents()];
      answer[1]([event('second')]);
      answer[0]([event('first')]);
      await Promise.all(reads);

      expect(useCalendarStore.getState().events.map((e) => e.id)).toEqual([
        'second',
      ]);
      expect(useCalendarStore.getState().hasLoaded).toBe(true);
    });

    it.each([
      ['a day', '2027-01-13T00:00:00Z', true],
      ['no end', undefined, true],
      // Marked all day by Tali, then given hours.
      ['hours', '2027-01-12T01:00:00Z', false],
    ])('reads an event marked all day with %s', async (_, end_at, allDay) => {
      (api.getEvents as any).mockResolvedValue([
        {
          event_id: 'e',
          title: 'e',
          start_at: '2027-01-12T00:00:00Z',
          end_at,
          all_day: true,
        },
      ]);
      await useCalendarStore.getState().fetchEvents();
      expect(useCalendarStore.getState().events[0].allDay).toBe(allDay);
    });
  });

  describe('the event just saved', () => {
    const saved = {
      event_id: 'e1',
      title: 'Coaching',
      start_at: '2027-01-12T10:00:00Z',
      end_at: '2027-01-12T11:00:00Z',
    };
    const shown = () => {
      const { currentDate, weekStart, revealedId } =
        useCalendarStore.getState();
      return { currentDate, weekStart, revealedId };
    };

    beforeEach(() => {
      useCalendarStore.setState({ revealedId: null });
      (api.getEvents as any).mockResolvedValue([saved]);
    });

    it('is shown once created, weeks away or not', async () => {
      (api.createEvent as any).mockResolvedValue(saved);
      await useCalendarStore.getState().addEvent(saved);

      expect(shown()).toEqual({
        currentDate: new Date(saved.start_at),
        weekStart: new Date(2027, 0, 11),
        revealedId: 'e1',
      });

      useCalendarStore.getState().setCurrentDate(new Date());
      expect(shown().revealedId).toBeNull();
    });

    it('loses its mark when the view changes: the focus is on the switch', () => {
      const store = useCalendarStore.getState();

      store.revealEvent({ id: 'e1', start: new Date() });
      store.setCalendarLayoutMode('list');
      expect(shown().revealedId).toBeNull();

      store.revealEvent({ id: 'e1', start: new Date() });
      store.setCalendarViewMode('day');
      expect(shown().revealedId).toBeNull();

      store.setCalendarViewMode('week');
      store.setCalendarLayoutMode('table');
    });

    it('is shown after its form, not after a drag', async () => {
      const event = { id: 'e1', start: new Date(), end: new Date() } as any;
      useCalendarStore.setState({ events: [event] });
      (api.updateEvent as any).mockResolvedValue(saved);

      await useCalendarStore.getState().updateEvent('e1', saved);
      expect(shown().revealedId).toBeNull();

      useCalendarStore.setState({ isModalOpen: true });
      await useCalendarStore.getState().updateEvent('e1', saved);
      expect(shown().revealedId).toBe('e1');
    });

    it('leaves the view alone when it could not be saved', async () => {
      const before = shown();
      const consoleSpy = vi
        .spyOn(console, 'error')
        .mockImplementation(() => {});
      (api.createEvent as any).mockRejectedValue(new Error('500'));
      await useCalendarStore.getState().addEvent(saved);
      expect(shown()).toEqual(before);
      consoleSpy.mockRestore();
    });
  });

  describe('Tali’s « Modifier »', () => {
    it('opens the form on a new event Tali proposes', () => {
      const onSaved = vi.fn();
      const start = new Date(2027, 0, 12, 14);
      const end = new Date(2027, 0, 12, 15);
      useCalendarStore
        .getState()
        .openModalForTali(
          { title: 'Qonto interview', onSaved },
          { start, end },
        );
      const state = useCalendarStore.getState();
      expect(state.isModalOpen).toBe(true);
      expect(state.modalTali).toEqual({ title: 'Qonto interview', onSaved });
      expect(state.modalInitialDate).toBe(start);
      expect(state.modalInitialEndDate).toBe(end);
      expect(state.modalEventToEdit).toBeNull();
      useCalendarStore.getState().closeModal();
      expect(useCalendarStore.getState().modalTali).toBeNull();
    });

    it('opens the form on the event to move', () => {
      const event = {
        id: 'e1',
        event_id: 'e1',
        title: 'Alan check-in',
        start: new Date(2027, 0, 15, 14),
        end: new Date(2027, 0, 15, 14, 45),
        user_id: 'u1',
        created_at: '',
        updated_at: '',
      };
      useCalendarStore
        .getState()
        .openModalForTali({ onSaved: vi.fn() }, { event });
      expect(useCalendarStore.getState().modalEventToEdit).toBe(event);
      // The agenda's own openings are not Tali's.
      useCalendarStore.getState().openModalForEdit(event);
      expect(useCalendarStore.getState().modalTali).toBeNull();
    });

    it('says whether a created or updated event was saved', async () => {
      (api.createEvent as any).mockResolvedValueOnce({
        event_id: 'e2',
        title: 'Qonto interview',
        start_at: '2027-01-12T13:00:00Z',
        end_at: '2027-01-12T14:00:00Z',
      });
      await expect(
        useCalendarStore.getState().addEvent({
          title: 'Qonto interview',
          start_at: '2027-01-12T13:00:00Z',
        }),
      ).resolves.toBe(true);
      (api.createEvent as any).mockRejectedValueOnce(new Error('500'));
      await expect(
        useCalendarStore.getState().addEvent({
          title: 'Qonto interview',
          start_at: '2027-01-12T13:00:00Z',
        }),
      ).resolves.toBe(false);
      (api.updateEvent as any).mockRejectedValueOnce(new Error('500'));
      await expect(
        useCalendarStore.getState().updateEvent('e2', { title: 'x' }),
      ).resolves.toBe(false);
    });
  });
});
