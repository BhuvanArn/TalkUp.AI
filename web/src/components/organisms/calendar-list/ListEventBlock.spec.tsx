import { getEventColorData } from '@/utils/eventColors';
import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import ListEventBlock from './ListEventBlock';
import type { ListEventItem } from './types';

const show = (over: Partial<ListEventItem> = {}, original: object = {}) => {
  const { container } = render(
    <ListEventBlock
      event={{
        title: 'Team Sync',
        subtitle: 'Roadmap and blockers',
        color: 'red',
        startTime: '09:00',
        endTime: '10:00',
        originalEvent: {
          id: 'e1',
          user_id: 'u1',
          end: new Date(2100, 0, 1),
          ...original,
        } as never,
        ...over,
      }}
      onClick={vi.fn()}
    />,
  );
  const lines = Array.from(
    screen.getByRole('button').querySelectorAll('span:not([aria-hidden])'),
    (line) => line.textContent,
  );
  return { container, lines };
};

describe('ListEventBlock', () => {
  it('shows the hours, title, description and colour', () => {
    const { container, lines } = show();

    expect(lines).toEqual([
      '09:00 to 10:00',
      'Team Sync',
      'Roadmap and blockers',
    ]);
    expect(container.querySelector('[aria-hidden="true"]')).toHaveStyle({
      backgroundColor: getEventColorData('red').border,
    });
  });

  it('says that an event lasts the day', () => {
    expect(show({ subtitle: '' }, { allDay: true }).lines).toEqual([
      'All day',
      'Team Sync',
    ]);
  });

  it('says where an interview leads, and that its hour is not known', () => {
    const { lines } = show(
      { title: 'Interview · Qonto', subtitle: 'Backend engineer' },
      { allDay: true, applicationId: 'a1' },
    );

    expect(lines).toEqual([
      'No time set',
      'Interview · Qonto',
      'Backend engineer',
      'Prepare for the interview',
    ]);
  });

  it('no longer offers to prepare for an interview gone by', () => {
    const { lines } = show(
      { subtitle: '' },
      { allDay: true, applicationId: 'a1', end: new Date(2025, 0, 1) },
    );

    expect(lines.at(-1)).toBe('View the application');
  });
});
