import { CalendarEvent } from '@/stores/useCalendarStore';

/**
 * Represents a single event item in the calendar list view.
 */
export interface ListEventItem {
  /** The title of the event. */
  title: string;
  /** The subtitle or description of the event. */
  subtitle: string;
  /** The color identifier for the event. */
  color: string;
  /** The start time of the event formatted as a string (e.g., "HH:mm"). */
  startTime: string;
  /** The end time of the event formatted as a string (e.g., "HH:mm"). */
  endTime: string;
  /** The original calendar event object. */
  originalEvent: CalendarEvent;
}

/**
 * Represents the data for a single day in the calendar list.
 */
export interface CalendarListDayData {
  /** The name of the day (e.g., "Monday"). */
  dayName: string;
  /** The day of the month (e.g., 15). */
  date: number;
  /** The full date object for the day. */
  fullDate: Date;
  /** Indicates if this day is the current date. */
  isToday: boolean;
  /** An array of events scheduled for this day. */
  events: ListEventItem[];
}

/**
 * Props for the CalendarListDayHeader component.
 */
export interface CalendarListDayHeaderProps {
  /** The day the header names. */
  day: CalendarListDayData;
  /** Opens that day alone; left out where there is no such view. */
  onDayClick?: (date: Date) => void;
}

/**
 * Props for the CalendarListDayGroup component.
 */
export interface CalendarListDayGroupProps {
  /** The data for the day to display. */
  day: CalendarListDayData;
  /** Callback function triggered when an event is clicked. */
  onEventClick: (event: ListEventItem) => void;
  /** Callback function triggered when the add event button is clicked. */
  onCreateEvent: (date: Date) => void;
  /** Opens that day alone; left out where there is no such view. */
  onDayClick?: (date: Date) => void;
}

/**
 * ListEventBlock component props.
 */
export interface ListEventBlockProps {
  event: ListEventItem;
  /** Opens the event, or the application of an interview. */
  onClick: () => void;
}
