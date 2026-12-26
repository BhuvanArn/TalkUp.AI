import { useCalendarStore } from '@/stores/useCalendarStore';
import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { useCalendarEventModal } from './useCalendarEventModal';

vi.mock('@/stores/useCalendarStore', () => ({
  useCalendarStore: vi.fn(),
}));

describe('useCalendarEventModal', () => {
  const mockAddEvent = vi.fn();
  const mockUpdateEvent = vi.fn();
  const mockDeleteEvent = vi.fn();
  const mockCloseModal = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    (useCalendarStore as any).mockReturnValue({
      isModalOpen: true,
      modalInitialDate: new Date('2025-11-17T10:00:00'),
      modalInitialEndDate: new Date('2025-11-17T11:00:00'),
      modalEventToEdit: null,
      addEvent: mockAddEvent,
      updateEvent: mockUpdateEvent,
      deleteEvent: mockDeleteEvent,
      closeModal: mockCloseModal,
    });
  });

  it('should initialize form with default values', () => {
    const { result } = renderHook(() => useCalendarEventModal());

    expect(result.current.formData.title).toBe('');
    expect(result.current.formData.startTime).toBe('10:00');
    expect(result.current.formData.endTime).toBe('11:00');
  });

  it('should handle input changes', () => {
    const { result } = renderHook(() => useCalendarEventModal());

    act(() => {
      result.current.handleInputChange({
        target: { name: 'title', value: 'New Title' },
      } as any);
    });

    expect(result.current.formData.title).toBe('New Title');
  });

  it('should submit new event', async () => {
    const { result } = renderHook(() => useCalendarEventModal());

    act(() => {
      result.current.handleInputChange({
        target: { name: 'title', value: 'New Event' },
      } as any);
    });

    await act(async () => {
      await result.current.handleSubmit();
    });

    expect(mockAddEvent).toHaveBeenCalledWith(
      expect.objectContaining({ all_day: false }),
    );
  });

  it('should validate multi-day events', async () => {
    const { result } = renderHook(() => useCalendarEventModal());

    // Set end date to next day
    act(() => {
      result.current.setFormData((prev) => ({
        ...prev,
        title: 'Multi-day Event',
        endDate: '2025-11-18',
      }));
    });

    await act(async () => {
      await result.current.handleSubmit();
    });

    expect(result.current.errorMessage).toBe(
      'Events cannot span multiple days.',
    );
    expect(mockAddEvent).not.toHaveBeenCalled();

    // A refused date field takes over: the stale form error goes.
    act(() => result.current.clearError());
    expect(result.current.errorMessage).toBeNull();
  });

  describe('opened by Tali (« Modifier »)', () => {
    it('fills the title Tali proposes, and says once the event is saved', async () => {
      const onSaved = vi.fn();
      mockAddEvent.mockResolvedValueOnce(true);
      (useCalendarStore as any).mockReturnValue({
        isModalOpen: true,
        modalInitialDate: new Date('2027-01-12T14:00:00'),
        modalInitialEndDate: new Date('2027-01-12T15:00:00'),
        modalEventToEdit: null,
        modalTali: { title: 'Qonto interview', onSaved },
        addEvent: mockAddEvent,
        updateEvent: mockUpdateEvent,
        deleteEvent: mockDeleteEvent,
        closeModal: mockCloseModal,
      });
      const { result } = renderHook(() => useCalendarEventModal());
      expect(result.current.fromTali).toBe(true);
      expect(result.current.formData.title).toBe('Qonto interview');
      expect(result.current.formData.startTime).toBe('14:00');

      await act(async () => {
        await result.current.handleSubmit();
      });
      expect(mockAddEvent).toHaveBeenCalledWith(
        expect.objectContaining({ title: 'Qonto interview' }),
      );
      expect(onSaved).toHaveBeenCalledWith(true);
    });

    it('says when the event could not be saved', async () => {
      const onSaved = vi.fn();
      mockAddEvent.mockResolvedValueOnce(false);
      (useCalendarStore as any).mockReturnValue({
        isModalOpen: true,
        modalInitialDate: new Date('2027-01-12T14:00:00'),
        modalInitialEndDate: new Date('2027-01-12T15:00:00'),
        modalEventToEdit: null,
        modalTali: { title: 'Qonto interview', onSaved },
        addEvent: mockAddEvent,
        updateEvent: mockUpdateEvent,
        deleteEvent: mockDeleteEvent,
        closeModal: mockCloseModal,
      });
      const { result } = renderHook(() => useCalendarEventModal());
      await act(async () => {
        await result.current.handleSubmit();
      });
      expect(onSaved).toHaveBeenCalledWith(false);
    });
  });
});
