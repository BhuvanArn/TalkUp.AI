import { describe, expect, it, vi } from 'vitest';

import { calendarLinks } from './calendar-links';

vi.mock('@/config/env', () => ({ API_BASE_URL: 'https://api.example' }));

describe('calendarLinks', () => {
  it('opens the same private address in each calendar', () => {
    const links = calendarLinks('t0k-en_');
    const feed = 'https://api.example/v1/api/calendar/t0k-en_.ics';
    const webcal = 'webcal://api.example/v1/api/calendar/t0k-en_.ics';

    expect(links.feed).toBe(feed);
    expect(links.apple).toBe(webcal);
    expect(new URL(links.google).searchParams.get('cid')).toBe(webcal);
    expect(new URL(links.outlook).searchParams.get('url')).toBe(feed);
  });
});
