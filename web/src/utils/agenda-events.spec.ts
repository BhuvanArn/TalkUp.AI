import type { Application } from '@/services/applications/types';
import type { CalendarEvent } from '@/stores/useCalendarStore';
import { describe, expect, it } from 'vitest';

import {
  interviewEvents,
  isOnDay,
  newEventSlot,
  nextEvent,
} from './agenda-events';

const app = (over: Partial<Application>) =>
  ({
    applicationId: 'a1',
    customName: null,
    companyName: 'Qonto',
    jobTitle: 'Backend engineer',
    status: 'interview',
    interviewAt: new Date(2027, 0, 12, 12).toISOString(),
    ...over,
  }) as Application;

const event = (id: string, start: Date, end: Date, allDay = false) =>
  ({ id, start, end, allDay }) as CalendarEvent;

describe('interviewEvents', () => {
  const read = (over: Partial<Application> = {}) =>
    interviewEvents([app(over)], (name) => `Interview · ${name}`);

  it.each([0, 12])(
    'makes a whole day of an interview, stored at %s:00 of it',
    (hour) => {
      expect(
        read({ interviewAt: new Date(2027, 0, 12, hour).toISOString() }),
      ).toEqual([
        expect.objectContaining({
          applicationId: 'a1',
          title: 'Interview · Qonto',
          description: 'Backend engineer',
          start: new Date(2027, 0, 12),
          end: new Date(2027, 0, 13),
          allDay: true,
        }),
      ]);
    },
  );

  it('leaves out what has no date or was refused', () => {
    expect(read({ interviewAt: null })).toEqual([]);
    expect(read({ status: 'rejected' })).toEqual([]);
  });

  it('names it as the person did, and says the job once', () => {
    expect(read({ customName: 'Dream job' })[0].title).toBe(
      'Interview · Dream job',
    );
    expect(read({ companyName: null })[0]).toMatchObject({
      title: 'Interview · Backend engineer',
      description: '',
    });
  });
});

describe('isOnDay', () => {
  it('puts an event on its day, or on each it covers', () => {
    const hours = event(
      'h',
      new Date(2027, 0, 12, 23),
      new Date(2027, 0, 13, 1),
    );
    expect(isOnDay(hours, new Date(2027, 0, 12, 8))).toBe(true);
    // A night train is there in the morning too, not a day that ends at 0:00.
    expect(isOnDay(hours, new Date(2027, 0, 13, 8))).toBe(true);
    const late = event('m', new Date(2027, 0, 12, 23), new Date(2027, 0, 13));
    expect(isOnDay(late, new Date(2027, 0, 13, 8))).toBe(false);

    const days = event('d', new Date(2027, 0, 12), new Date(2027, 0, 14), true);
    expect(
      [11, 12, 13, 14].map((day) => isOnDay(days, new Date(2027, 0, day, 15))),
    ).toEqual([false, true, true, false]);
  });

  it('keeps a whole day saved without an end', () => {
    const day = event('d', new Date(2027, 0, 12), new Date(2027, 0, 12), true);
    expect(isOnDay(day, new Date(2027, 0, 12, 9))).toBe(true);
  });
});

describe('nextEvent', () => {
  const now = new Date(2027, 0, 12, 14);
  const past = event('p', new Date(2027, 0, 12, 13), new Date(2027, 0, 12, 15));
  const soon = event('s', new Date(2027, 0, 12, 16), new Date(2027, 0, 12, 17));
  const later = event('l', new Date(2027, 1, 1, 9), new Date(2027, 1, 1, 10));

  it('is the first one still to start', () => {
    expect(nextEvent([past, later, soon], now)?.id).toBe('s');
    expect(nextEvent([past], now)).toBeUndefined();
  });

  it('keeps the interview of the day until the day is over', () => {
    const today = event(
      'i',
      new Date(2027, 0, 12),
      new Date(2027, 0, 13),
      true,
    );
    const over = event('o', new Date(2027, 0, 11), new Date(2027, 0, 12), true);
    expect(nextEvent([soon, over, today], now)?.id).toBe('i');
  });
});

describe('newEventSlot', () => {
  const at = (day: number, hour: number, minute = 0) =>
    new Date(2027, 0, day, hour, minute);

  it.each([
    ['another day', at(20, 17), at(12, 14), at(20, 9)],
    ['today, early', at(12, 0), at(12, 6), at(12, 9)],
    ['today, in the afternoon', at(12, 0), at(12, 14, 20), at(12, 15)],
  ])('offers an hour: %s', (_, day, now, start) => {
    expect(newEventSlot(day, now)).toEqual({
      start,
      end: new Date(start.getTime() + 60 * 60 * 1000),
    });
  });

  it.each([22, 23])('ends the day it starts, asked at %s:30', (hour) => {
    expect(newEventSlot(at(12, 0), at(12, hour, 30))).toEqual({
      start: at(12, 23),
      end: at(12, 23, 59),
    });
  });
});
