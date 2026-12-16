import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  activeFacets,
  filterApplications,
  joinList,
  matchesQuery,
  parseApplicationsSearch,
  sortApplications,
  splitList,
  withoutFacet,
} from './filters';
import type { Application } from './types';

const app = (overrides: Partial<Application>): Application => ({
  applicationId: overrides.applicationId ?? 'a',
  companyName: 'Qonto',
  jobTitle: 'Data engineer',
  customName: null,
  status: 'sent',
  offerUrl: null,
  offerDetails: null,
  cvDetails: null,
  appliedAt: '2026-11-01T00:00:00.000Z',
  interviewAt: null,
  updatedAt: '2026-12-01T00:00:00.000Z',
  matchScore: null,
  matchScoreStatus: 'failed',
  ...overrides,
});

// Monday 7 Dec 2026, noon.
const NOW = new Date('2026-12-07T12:00:00');

describe('parseApplicationsSearch', () => {
  it('keeps known values and drops unknown ones', () => {
    expect(
      parseApplicationsSearch({
        view: 'table',
        q: 'qonto',
        status: 'sent,interview',
        interview: 'week',
        sort: 'match',
        dir: 'asc',
      }),
    ).toEqual({
      view: 'table',
      q: 'qonto',
      status: 'sent,interview',
      company: undefined,
      interview: 'week',
      sort: 'match',
      dir: 'asc',
    });
    expect(
      parseApplicationsSearch({
        view: 'grid',
        q: '  ',
        interview: 'tomorrow',
        sort: 'salary',
        dir: 'up',
        status: 42,
      }),
    ).toEqual({
      view: undefined,
      q: undefined,
      status: undefined,
      company: undefined,
      interview: undefined,
      sort: undefined,
      dir: undefined,
    });
  });
});

describe('matchesQuery', () => {
  it('matches the company or the role, ignoring case and accents', () => {
    const a = app({ companyName: 'École 42', jobTitle: 'Développeur Go' });
    expect(matchesQuery(a, 'ecole')).toBe(true);
    expect(matchesQuery(a, 'DEVELOPPEUR')).toBe(true);
    expect(matchesQuery(a, 'rust')).toBe(false);
    expect(matchesQuery(a, '   ')).toBe(true);
  });

  it('matches the name the user gave the application', () => {
    const a = app({ companyName: 'Qonto', customName: 'Mon alternance Go' });
    expect(matchesQuery(a, 'alternance')).toBe(true);
  });

  it('copes with a missing company or role', () => {
    const a = app({ companyName: null, jobTitle: null });
    expect(matchesQuery(a, 'qonto')).toBe(false);
  });
});

describe('filterApplications', () => {
  const apps = [
    app({ applicationId: '1', companyName: 'Qonto', status: 'sent' }),
    app({
      applicationId: '2',
      companyName: 'Qonto',
      status: 'interview',
      interviewAt: '2026-12-10T09:00:00',
    }),
    app({
      applicationId: '3',
      companyName: 'Alan',
      status: 'interview',
      interviewAt: '2026-12-21T09:00:00',
    }),
    app({
      applicationId: '4',
      companyName: 'OVHcloud',
      status: 'rejected',
      interviewAt: '2026-11-20T09:00:00',
    }),
    app({ applicationId: '5', companyName: 'Doctolib', interviewAt: 'bad' }),
  ];
  const ids = (list: Application[]) => list.map((a) => a.applicationId);

  it('combines the search with every filter', () => {
    expect(ids(filterApplications(apps, { q: 'qonto' }, NOW))).toEqual([
      '1',
      '2',
    ]);
    expect(
      ids(filterApplications(apps, { status: 'interview,rejected' }, NOW)),
    ).toEqual(['2', '3', '4']);
    expect(
      ids(filterApplications(apps, { company: 'Alan,OVHcloud' }, NOW)),
    ).toEqual(['3', '4']);
    expect(
      ids(filterApplications(apps, { q: 'qonto', status: 'interview' }, NOW)),
    ).toEqual(['2']);
  });

  it('filters by interview date: this week, this month, none, past', () => {
    expect(ids(filterApplications(apps, { interview: 'week' }, NOW))).toEqual([
      '2',
    ]);
    expect(ids(filterApplications(apps, { interview: 'month' }, NOW))).toEqual([
      '2',
      '3',
    ]);
    // An unparsable date counts as no date.
    expect(ids(filterApplications(apps, { interview: 'none' }, NOW))).toEqual([
      '1',
      '5',
    ]);
    expect(ids(filterApplications(apps, { interview: 'past' }, NOW))).toEqual([
      '4',
    ]);
  });

  it('leaves the interviews already past out of this week and this month', () => {
    // Friday 11 Dec: the 10 Dec interview is past, the 21 Dec one still ahead.
    const friday = new Date('2026-12-11T12:00:00');
    expect(
      ids(filterApplications(apps, { interview: 'week' }, friday)),
    ).toEqual([]);
    expect(
      ids(filterApplications(apps, { interview: 'month' }, friday)),
    ).toEqual(['3']);
    expect(
      ids(filterApplications(apps, { interview: 'past' }, friday)),
    ).toEqual(['2', '4']);
  });

  it('keeps an interview ahead all through its day, not past from midnight', () => {
    // A day picked in the date field: stored at its local midnight.
    const today = [
      app({
        applicationId: 't',
        interviewAt: new Date(2026, 11, 7).toISOString(),
      }),
    ];
    expect(ids(filterApplications(today, { interview: 'past' }, NOW))).toEqual(
      [],
    );
    expect(ids(filterApplications(today, { interview: 'week' }, NOW))).toEqual([
      't',
    ]);
    const nextDay = new Date('2026-12-08T00:30:00');
    expect(
      ids(filterApplications(today, { interview: 'past' }, nextDay)),
    ).toEqual(['t']);
  });

  it('reads this week and this month from the given date, not the clock', () => {
    const later = new Date('2027-01-05T12:00:00');
    expect(ids(filterApplications(apps, { interview: 'week' }, later))).toEqual(
      [],
    );
    expect(ids(filterApplications(apps, { interview: 'past' }, later))).toEqual(
      ['2', '3', '4'],
    );
  });

  it('ignores unknown statuses in the URL', () => {
    expect(ids(filterApplications(apps, { status: 'bogus' }, NOW))).toEqual(
      ids(apps),
    );
  });
});

describe('splitList / joinList', () => {
  it('round-trips names holding a comma or a percent sign', () => {
    const names = ['Acme, Inc.', '100% Remote', 'Qonto'];
    const joined = joinList(names);
    expect(joined).toBe('Acme%2C Inc.,100%25 Remote,Qonto');
    expect(splitList(joined)).toEqual(names);
    expect(joinList([])).toBeUndefined();
  });
});

describe('activeFacets / withoutFacet', () => {
  it('lists the facets that narrow the list', () => {
    expect(activeFacets({ view: 'table', sort: 'match' })).toEqual([]);
    expect(
      activeFacets({ q: 'x', status: 'sent', company: 'A', interview: 'past' }),
    ).toEqual(['q', 'status', 'company', 'interview']);
    expect(
      activeFacets(withoutFacet({ q: 'x', status: 'sent' }, 'status')),
    ).toEqual(['q']);
  });
});

describe('sortApplications', () => {
  beforeEach(() => vi.useFakeTimers({ now: NOW }));
  afterEach(() => vi.useRealTimers());

  const apps = [
    app({ applicationId: '1', companyName: 'qonto', matchScore: 68 }),
    app({ applicationId: '2', companyName: 'Alan', matchScore: null }),
    app({ applicationId: '3', companyName: 'Écosia', matchScore: 81 }),
  ];
  const ids = (list: Application[]) => list.map((a) => a.applicationId);

  it('sorts text without regard to case or accents', () => {
    expect(ids(sortApplications(apps, 'company', 'asc'))).toEqual([
      '2',
      '3',
      '1',
    ]);
    expect(ids(sortApplications(apps, 'company', 'desc'))).toEqual([
      '1',
      '3',
      '2',
    ]);
  });

  it('sorts the company column on the name it shows', () => {
    const renamed = [
      app({ applicationId: '1', companyName: 'Qonto', customName: 'Alpha' }),
      app({ applicationId: '2', companyName: 'Alan' }),
    ];
    expect(ids(sortApplications(renamed, 'company', 'asc'))).toEqual([
      '2',
      '1',
    ]);
  });

  it('keeps empty values last in both directions', () => {
    expect(ids(sortApplications(apps, 'match', 'desc'))).toEqual([
      '3',
      '1',
      '2',
    ]);
    expect(ids(sortApplications(apps, 'match', 'asc'))).toEqual([
      '1',
      '3',
      '2',
    ]);
  });

  it('sorts statuses in board order and keeps ties stable', () => {
    const list = [
      app({ applicationId: 'r', status: 'rejected' }),
      app({ applicationId: 's1', status: 'sent' }),
      app({ applicationId: 'i', status: 'interview' }),
      app({ applicationId: 's2', status: 'sent' }),
    ];
    expect(ids(sortApplications(list, 'status', 'asc'))).toEqual([
      's1',
      's2',
      'i',
      'r',
    ]);
  });
});
