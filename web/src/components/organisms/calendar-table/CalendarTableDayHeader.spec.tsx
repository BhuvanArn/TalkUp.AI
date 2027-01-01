import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import CalendarTableDayHeader from './CalendarTableDayHeader';

describe('CalendarTableDayHeader', () => {
  it.each([true, false])('names a day (today: %s)', (isToday) => {
    render(
      <CalendarTableDayHeader dayName="Thu" date={10} isToday={isToday} />,
    );

    expect(screen.getByText('Thu')).toBeInTheDocument();
    expect(screen.getByText('10').classList.contains('bg-accent')).toBe(
      isToday,
    );
  });
});
