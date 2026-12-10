import type { TaliConversationSummary } from '@/services/tali/types';

/**
 * Groups of Tali's history (piste A of `tali-historique`). The server keeps a
 * conversation 30 days after its last message, so the last group is the last
 * group: nothing is older.
 */
export type TaliHistoryGroup = 'today' | 'yesterday' | 'week' | 'month';

const startOfDay = (date: Date) =>
  new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();

const DAY_MS = 24 * 60 * 60 * 1000;

/** The group of a date, in the user's own time zone. */
export const historyGroupOf = (iso: string, now: Date): TaliHistoryGroup => {
  const today = startOfDay(now);
  const day = startOfDay(new Date(iso));
  if (day >= today) return 'today';
  if (day >= today - DAY_MS) return 'yesterday';
  if (day >= today - 7 * DAY_MS) return 'week';
  return 'month';
};

/** Conversations by group, in the list's order (most recent first). */
export const groupConversations = (
  items: TaliConversationSummary[],
  now: Date,
): { group: TaliHistoryGroup; items: TaliConversationSummary[] }[] => {
  const groups: {
    group: TaliHistoryGroup;
    items: TaliConversationSummary[];
  }[] = [];
  for (const item of items) {
    const group = historyGroupOf(item.lastActivityAt, now);
    const last = groups[groups.length - 1];
    if (last?.group === group) last.items.push(item);
    else groups.push({ group, items: [item] });
  }
  return groups;
};

/**
 * When a conversation was last active, as short as its group allows: the time
 * today and yesterday, the weekday within a week, the date beyond. With two
 * conversations of the same title, this is what tells them apart.
 */
export const formatHistoryWhen = (
  iso: string,
  now: Date,
  intlLocale: string,
): string => {
  const date = new Date(iso);
  switch (historyGroupOf(iso, now)) {
    case 'today':
    case 'yesterday':
      return date.toLocaleTimeString(intlLocale, {
        hour: '2-digit',
        minute: '2-digit',
      });
    case 'week':
      return date.toLocaleDateString(intlLocale, { weekday: 'short' });
    default:
      return date.toLocaleDateString(intlLocale, {
        day: 'numeric',
        month: 'short',
      });
  }
};
