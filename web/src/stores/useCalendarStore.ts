import {
  createEvent,
  deleteEvent,
  getEvents,
  updateEvent,
} from '@/services/agenda/http';
import {
  AgendaEvent,
  CreateEventDto,
  GetEventsQueryDto,
  UpdateEventDto,
} from '@/services/agenda/types';
import {
  addDays,
  endOfDay,
  endOfWeek,
  startOfDay,
  startOfWeek,
  subDays,
} from 'date-fns';
import type { ParseKeys } from 'i18next';
import { create } from 'zustand';

/**
 * Extended event interface for the frontend (react-big-calendar).
 * We convert ISO strings to Date objects.
 */
export interface CalendarEvent
  extends Omit<AgendaEvent, 'start_at' | 'end_at'> {
  id: string;
  start: Date;
  end: Date;
}

interface CalendarState {
  currentDate: Date;
  weekStart: Date;
  events: CalendarEvent[];
  isLoading: boolean;
  /** Translation key of the last error; translated at render. */
  error: ParseKeys<'app'> | null;

  calendarViewMode: 'week' | 'day';
  calendarLayoutMode: 'list' | 'table';

  // Modal State
  isModalOpen: boolean;
  modalInitialDate: Date | null;
  modalInitialEndDate: Date | null;
  modalEventToEdit: CalendarEvent | null;
  /**
   * Set when Tali's receipt opened the form (« Modifier » on a proposed
   * event): the title it proposes, and what to do once the form is saved or
   * fails. Its form is the one in Tali's panel, not the agenda page's.
   */
  modalTali: TaliEventEdit | null;

  // Actions
  setCurrentDate: (date: Date) => void;
  setCalendarViewMode: (mode: 'week' | 'day') => void;
  setCalendarLayoutMode: (mode: 'list' | 'table') => void;
  fetchEvents: () => Promise<void>;
  /** Resolves `true` once the server saved it, `false` when it failed. */
  addEvent: (eventData: CreateEventDto) => Promise<boolean>;
  /** Resolves `true` once the server saved it, `false` when it failed. */
  updateEvent: (id: string, eventData: UpdateEventDto) => Promise<boolean>;
  deleteEvent: (id: string) => Promise<void>;

  // Modal Actions
  openModalForCreation: (start: Date, end?: Date) => void;
  openModalForEdit: (event: CalendarEvent) => void;
  /** Opens the form on what Tali proposes: a new event, or an event moved. */
  openModalForTali: (
    edit: TaliEventEdit,
    proposal: { event: CalendarEvent } | { start: Date; end: Date },
  ) => void;
  closeModal: () => void;

  /**
   * Retrieves the single event that is closest to the current time, and is still in the future.
   * @returns {CalendarEvent | undefined} The next upcoming event or undefined if none exists.
   */
  getNextUpcomingEvent: () => CalendarEvent | undefined;
}

/** What Tali's receipt needs from the agenda's form. */
export interface TaliEventEdit {
  /** The title of a new event Tali proposes */
  title?: string;
  /** Called when Save is pressed, before the request. */
  onSaving?: () => void;
  /** Called once the form was sent: saved (`true`) or failed (`false`). */
  onSaved: (ok: boolean) => void;
}

const getFetchQueryRange = (
  currentDate: Date,
  viewMode: 'week' | 'day',
): GetEventsQueryDto => {
  if (viewMode === 'day') {
    // Day view fetches a tight range with a small buffer to keep nearby events available.
    return {
      start_at: startOfDay(subDays(currentDate, 1)).toISOString(),
      end_at: endOfDay(addDays(currentDate, 1)).toISOString(),
    };
  }

  // Week view fetches current week plus one week around it to reduce refetch churn.
  return {
    start_at: startOfWeek(subDays(currentDate, 7), {
      weekStartsOn: 1,
    }).toISOString(),
    end_at: endOfWeek(addDays(currentDate, 7), {
      weekStartsOn: 1,
    }).toISOString(),
  };
};

const mapAgendaEventToCalendarEvent = (event: AgendaEvent): CalendarEvent => ({
  ...event,
  id: event.event_id,
  start: new Date(event.start_at),
  end: event.end_at ? new Date(event.end_at) : new Date(event.start_at), // Fallback if end is missing
});

export const useCalendarStore = create<CalendarState>((set, get) => ({
  currentDate: new Date(),
  weekStart: startOfWeek(new Date(), { weekStartsOn: 1 }),
  events: [],
  isLoading: false,
  error: null,
  calendarViewMode: 'week',
  calendarLayoutMode: 'table',

  isModalOpen: false,
  modalInitialDate: null,
  modalInitialEndDate: null,
  modalEventToEdit: null,
  modalTali: null,

  setCurrentDate: (date: Date) => {
    set({
      currentDate: date,
      weekStart: startOfWeek(date, { weekStartsOn: 1 }),
    });
    get().fetchEvents();
  },

  setCalendarViewMode: (mode: 'week' | 'day') => {
    set({ calendarViewMode: mode });
  },

  setCalendarLayoutMode: (mode: 'list' | 'table') => {
    set({ calendarLayoutMode: mode });
  },

  fetchEvents: async () => {
    set({ isLoading: true, error: null });
    try {
      const { currentDate, calendarViewMode } = get();
      const query = getFetchQueryRange(currentDate, calendarViewMode);
      const agendaEvents = await getEvents(query);
      const calendarEvents = agendaEvents.map(mapAgendaEventToCalendarEvent);

      set({ events: calendarEvents, isLoading: false });
    } catch (error) {
      console.error('Failed to fetch events:', error);
      set({
        error: 'agenda.errors.fetch',
        isLoading: false,
      });
    }
  },

  addEvent: async (eventData: CreateEventDto) => {
    const tempId = crypto.randomUUID();
    const tempEvent: CalendarEvent = {
      id: tempId,
      event_id: tempId,
      ...eventData,
      start: new Date(eventData.start_at),
      end: eventData.end_at
        ? new Date(eventData.end_at)
        : new Date(eventData.start_at),
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      user_id: 'temp-user', // This will be overwritten by the backend
    };

    const previousEvents = get().events;

    // Optimistic update
    set((state) => ({
      events: [...state.events, tempEvent],
      isLoading: true,
      isModalOpen: false,
      modalTali: null,
      error: null,
    }));

    try {
      const newEvent = await createEvent(eventData);
      const calendarEvent = mapAgendaEventToCalendarEvent(newEvent);

      set((state) => ({
        events: state.events.map((e) => (e.id === tempId ? calendarEvent : e)),
        isLoading: false,
      }));
      return true;
    } catch (error) {
      console.error('Failed to create event:', error);
      // Revert on failure
      set({
        events: previousEvents,
        error: 'agenda.errors.create',
        isLoading: false,
      });
      return false;
    }
  },

  updateEvent: async (id: string, eventData: UpdateEventDto) => {
    const previousEvents = get().events;

    // Optimistic update
    set((state) => ({
      events: state.events.map((e) => {
        if (e.id === id) {
          return {
            ...e,
            ...eventData,
            start: eventData.start_at ? new Date(eventData.start_at) : e.start,
            end: eventData.end_at ? new Date(eventData.end_at) : e.end,
          };
        }
        return e;
      }),
      isLoading: true, // Keep loading state true while request is in flight
      error: null,
    }));

    try {
      const updatedEvent = await updateEvent(id, eventData);
      const calendarEvent = mapAgendaEventToCalendarEvent(updatedEvent);

      // Confirm update with server data
      set((state) => ({
        events: state.events.map((e) => (e.id === id ? calendarEvent : e)),
        isLoading: false,
        isModalOpen: false,
        modalEventToEdit: null,
        modalTali: null,
      }));
      return true;
    } catch (error) {
      console.error('Failed to update event:', error);
      // Revert to previous state on failure
      set({
        events: previousEvents,
        error: 'agenda.errors.update',
        isLoading: false,
      });
      return false;
    }
  },

  deleteEvent: async (id: string) => {
    set({ isLoading: true, error: null });
    try {
      await deleteEvent(id);
      set((state) => ({
        events: state.events.filter((e) => e.id !== id),
        isLoading: false,
        isModalOpen: false,
        modalEventToEdit: null,
      }));
    } catch (error) {
      console.error('Failed to delete event:', error);
      set({
        error: 'agenda.errors.delete',
        isLoading: false,
      });
    }
  },

  openModalForCreation: (start: Date, end?: Date) => {
    set({
      isModalOpen: true,
      modalInitialDate: start,
      modalInitialEndDate: end || null,
      modalEventToEdit: null,
      modalTali: null,
    });
  },

  openModalForEdit: (event: CalendarEvent) => {
    set({
      isModalOpen: true,
      modalInitialDate: null,
      modalInitialEndDate: null,
      modalEventToEdit: event,
      modalTali: null,
    });
  },

  openModalForTali: (edit, proposal) => {
    set(
      'event' in proposal
        ? {
            isModalOpen: true,
            modalInitialDate: null,
            modalInitialEndDate: null,
            modalEventToEdit: proposal.event,
            modalTali: edit,
          }
        : {
            isModalOpen: true,
            modalInitialDate: proposal.start,
            modalInitialEndDate: proposal.end,
            modalEventToEdit: null,
            modalTali: edit,
          },
    );
  },

  closeModal: () => {
    set({
      isModalOpen: false,
      modalInitialDate: null,
      modalInitialEndDate: null,
      modalEventToEdit: null,
      modalTali: null,
    });
  },

  getNextUpcomingEvent: () => {
    const allEvents = get().events;
    const now = new Date();

    const futureEvents = allEvents.filter((event) => event.start > now);
    if (futureEvents.length === 0) {
      return undefined;
    }
    futureEvents.sort((a, b) => a.start.getTime() - b.start.getTime());
    return futureEvents[0];
  },
}));
