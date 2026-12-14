import { describe, expect, it } from 'vitest';

import {
  formatHistoryWhen,
  groupConversations,
  historyGroupOf,
} from './taliHistory';

// Thursday 10 December 2026, 15:00 local time.
const now = new Date(2026, 11, 10, 15, 0);
const at = (day: number, hour = 10) =>
  new Date(2026, 11, day, hour).toISOString();

describe('historyGroupOf', () => {
  it('groups by calendar day, in local time', () => {
    expect(historyGroupOf(at(10, 0), now)).toBe('today');
    expect(historyGroupOf(at(9, 23), now)).toBe('yesterday');
    expect(historyGroupOf(at(3), now)).toBe('week');
    expect(historyGroupOf(at(2), now)).toBe('month');
  });
});

describe('groupConversations', () => {
  it('keeps the order and starts a group at each change', () => {
    const groups = groupConversations(
      [
        { conversationId: 'a', title: 'A', lastActivityAt: at(10) },
        { conversationId: 'b', title: 'B', lastActivityAt: at(10, 8) },
        { conversationId: 'c', title: 'C', lastActivityAt: at(9) },
        { conversationId: 'd', title: 'D', lastActivityAt: at(1) },
      ],
      now,
    );
    expect(groups.map((g) => [g.group, g.items.length])).toEqual([
      ['today', 2],
      ['yesterday', 1],
      ['month', 1],
    ]);
  });
});

describe('formatHistoryWhen', () => {
  it('is as short as its group allows', () => {
    expect(formatHistoryWhen(at(10, 14), now, 'fr-FR')).toBe('14:00');
    expect(formatHistoryWhen(at(9, 9), now, 'fr-FR')).toBe('09:00');
    expect(formatHistoryWhen(at(8), now, 'fr-FR')).toBe('mar. 10:00');
    expect(formatHistoryWhen(at(1), now, 'en-US')).toBe('Dec 1 10:00 AM');
  });
});
