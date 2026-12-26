import type { CalendarEvent } from '@/stores/useCalendarStore';
import { render } from '@testing-library/react';
import { useRef } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useOpeningHour } from './useOpeningHour';

const HOUR = 52;
const MONDAY = new Date(2026, 11, 21);

const Grid = (props: {
  start?: Date;
  events?: CalendarEvent[];
  loaded?: boolean;
}) => {
  const { start = MONDAY, events = [], loaded = true } = props;
  const box = useRef<HTMLDivElement>(null);
  useOpeningHour(box, { start, days: 7 }, events, loaded);
  return (
    <div ref={box}>
      <div className="rbc-time-content" />
    </div>
  );
};
const at = (day: number, hour: number, allDay = false) =>
  ({
    start: new Date(2026, 11, day, hour),
    end: new Date(2026, 11, day, hour + 1),
    allDay,
  }) as CalendarEvent;
const hours = (container: HTMLElement) =>
  container.querySelector<HTMLElement>('.rbc-time-content')!;

describe('useOpeningHour', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 23, 10) });
    vi.spyOn(Element.prototype, 'scrollHeight', 'get').mockReturnValue(
      24 * HOUR,
    );
    vi.spyOn(Element.prototype, 'clientHeight', 'get').mockReturnValue(
      8 * HOUR,
    );
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it.each([
    ['the morning', [at(22, 14)], 8],
    ['an earlier event', [at(22, 6), at(24, 7)], 6],
    ['an evening, when there is nothing before', [at(22, 19)], 13],
    ['not the event of another week', [at(29, 5)], 8],
    ['not a whole day', [at(24, 0, true)], 8],
    [
      'not what is above the hours',
      [{ ...at(22, 1), end: new Date(2026, 11, 23, 1) }],
      8,
    ],
  ])('opens on %s', (_, events, hour) => {
    const { container } = render(<Grid events={events} />);
    expect(hours(container).scrollTop).toBe(hour * HOUR);
  });

  it('goes down to the present hour, this week only', () => {
    vi.setSystemTime(new Date(2026, 11, 23, 20));
    const { container, rerender } = render(<Grid />);
    expect(hours(container).scrollTop).toBe(14 * HOUR);

    rerender(<Grid start={new Date(2026, 11, 28)} />);
    expect(hours(container).scrollTop).toBe(8 * HOUR);
  });

  it('leaves the scroll to the person once the events are there', () => {
    const { container, rerender } = render(<Grid loaded={false} />);
    rerender(<Grid events={[at(22, 6)]} />);
    expect(hours(container).scrollTop).toBe(6 * HOUR);

    hours(container).scrollTop = 0;
    rerender(<Grid events={[at(22, 6), at(22, 9)]} />);
    expect(hours(container).scrollTop).toBe(0);
  });
});
