import { API_BASE_URL } from '@/config/env';
import { BASE_ROUTE } from '@/services/api';

export interface CalendarLinks {
  /** The address itself, to copy into any other calendar. */
  feed: string;
  google: string;
  apple: string;
  outlook: string;
}

/**
 * Where the private calendar link opens. `webcal://` is what Apple's calendar
 * answers to, and what Google expects in `cid` to subscribe to an address
 * rather than to one of its own calendars.
 */
export const calendarLinks = (token: string): CalendarLinks => {
  const feed = `${API_BASE_URL}${BASE_ROUTE}/calendar/${token}.ics`;
  const webcal = feed.replace(/^https?:/, 'webcal:');
  return {
    feed,
    google: `https://calendar.google.com/calendar/render?cid=${encodeURIComponent(webcal)}`,
    apple: webcal,
    outlook: `https://outlook.live.com/calendar/0/addfromweb?url=${encodeURIComponent(feed)}&name=TalkUp`,
  };
};
