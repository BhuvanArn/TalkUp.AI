import { applicationName } from '@/utils/applicationName';
import { isDayAhead } from '@/utils/date-input';
import { normalizeText } from '@/utils/normalizeText';
import { isSameMonth, isSameWeek, isValid } from 'date-fns';

import type { Application, ApplicationStatus } from './types';

/**
 * Search, filters, view and sort of the applications page (Figma Ap3 + Ap4).
 * They live in the URL so the back button and a shared link keep them.
 */
export type ApplicationsView = 'board' | 'table';
export type InterviewFilter = 'week' | 'month' | 'none' | 'past';
export type SortKey =
  | 'company'
  | 'role'
  | 'status'
  | 'interview'
  | 'match'
  | 'updated';
export type SortDir = 'asc' | 'desc';

export interface ApplicationsSearch {
  view?: ApplicationsView;
  q?: string;
  /** Comma-separated statuses, e.g. `sent,interview`. */
  status?: string;
  /** Comma-separated company names. */
  company?: string;
  interview?: InterviewFilter;
  sort?: SortKey;
  dir?: SortDir;
}

export const STATUSES: ApplicationStatus[] = [
  'sent',
  'interview',
  'accepted',
  'rejected',
];
export const INTERVIEW_FILTERS: InterviewFilter[] = [
  'week',
  'month',
  'none',
  'past',
];
const SORT_KEYS: SortKey[] = [
  'company',
  'role',
  'status',
  'interview',
  'match',
  'updated',
];

/** Below this many applications the page shows no search and no filters. */
export const MIN_APPLICATIONS_FOR_FILTERS = 3;

const oneOf = <T extends string>(value: unknown, allowed: readonly T[]) =>
  typeof value === 'string' && (allowed as readonly string[]).includes(value)
    ? (value as T)
    : undefined;

const nonEmpty = (value: unknown) =>
  typeof value === 'string' && value.trim() !== '' ? value : undefined;

/** Route `validateSearch`: keeps only known values, drops the rest. */
export const parseApplicationsSearch = (
  search: Record<string, unknown>,
): ApplicationsSearch => ({
  view: oneOf(search.view, ['board', 'table'] as const),
  q: nonEmpty(search.q),
  status: nonEmpty(search.status),
  company: nonEmpty(search.company),
  interview: oneOf(search.interview, INTERVIEW_FILTERS),
  sort: oneOf(search.sort, SORT_KEYS),
  dir: oneOf(search.dir, ['asc', 'desc'] as const),
});

// A company name may hold a comma ("Acme, Inc."): escape it (and "%") in
// each item so the list splits back into the same names.
const escapeItem = (item: string) =>
  item.replace(/%/g, '%25').replace(/,/g, '%2C');
const unescapeItem = (item: string) =>
  item.replace(/%2C/gi, ',').replace(/%25/g, '%');

export const splitList = (value: string | undefined): string[] =>
  value ? value.split(',').filter(Boolean).map(unescapeItem) : [];

export const joinList = (values: string[]): string | undefined =>
  values.length > 0 ? values.map(escapeItem).join(',') : undefined;

export const statusesOf = (search: ApplicationsSearch): ApplicationStatus[] =>
  splitList(search.status).filter((s): s is ApplicationStatus =>
    (STATUSES as string[]).includes(s),
  );

export const matchesQuery = (app: Application, query: string) => {
  const needle = normalizeText(query.trim());
  if (!needle) return true;
  return [app.customName, app.companyName, app.jobTitle].some(
    (field) => !!field && normalizeText(field).includes(needle),
  );
};

const interviewDate = (app: Application) => {
  if (!app.interviewAt) return null;
  const date = new Date(app.interviewAt);
  return isValid(date) ? date : null;
};

export const matchesInterview = (
  app: Application,
  filter: InterviewFilter,
  now: Date,
) => {
  const date = interviewDate(app);
  // The interview date is a day: it is past once that day is over.
  const ahead = date !== null && isDayAhead(date, now);
  switch (filter) {
    case 'none':
      return date === null;
    case 'past':
      return date !== null && !ahead;
    // This week and this month only hold interviews still ahead: those that
    // already took place are under "Past", so no interview is in both.
    case 'week':
      // Weeks start on Monday, as in both FR and the app's agenda.
      return (
        date !== null && ahead && isSameWeek(date, now, { weekStartsOn: 1 })
      );
    case 'month':
      return date !== null && ahead && isSameMonth(date, now);
  }
};

/** The parts of the search that narrow the list, one per toolbar control. */
export type Facet = 'q' | 'status' | 'company' | 'interview';

export const activeFacets = (search: ApplicationsSearch): Facet[] =>
  (['q', 'status', 'company', 'interview'] as const).filter((facet) => {
    if (facet === 'q') return !!search.q?.trim();
    if (facet === 'status') return statusesOf(search).length > 0;
    if (facet === 'company') return splitList(search.company).length > 0;
    return !!search.interview;
  });

export const filterApplications = (
  apps: Application[],
  search: ApplicationsSearch,
  now: Date = new Date(),
) => {
  const statuses = statusesOf(search);
  const companies = splitList(search.company);
  return apps.filter(
    (app) =>
      matchesQuery(app, search.q ?? '') &&
      (statuses.length === 0 || statuses.includes(app.status)) &&
      (companies.length === 0 ||
        (!!app.companyName && companies.includes(app.companyName))) &&
      (!search.interview || matchesInterview(app, search.interview, now)),
  );
};

/** The same search with one facet removed. */
export const withoutFacet = (
  search: ApplicationsSearch,
  facet: Facet,
): ApplicationsSearch => ({ ...search, [facet]: undefined });

export const DEFAULT_SORT: { key: SortKey; dir: SortDir } = {
  key: 'updated',
  dir: 'desc',
};

/** Direction a column sorts in on its first click: newest and best first. */
export const firstDir = (key: SortKey): SortDir =>
  key === 'updated' || key === 'match' ? 'desc' : 'asc';

const time = (iso: string | null) => {
  if (!iso) return null;
  const value = new Date(iso).getTime();
  return Number.isNaN(value) ? null : value;
};

const sortValue = (app: Application, key: SortKey): string | number | null => {
  switch (key) {
    case 'company': {
      // Sorts on what the column shows: the custom name when there is one.
      const name = applicationName(app);
      return name ? normalizeText(name) : null;
    }
    // The role cell may lead with the company once the application is
    // renamed (applicationSubtitle); the column still sorts on the role.
    case 'role':
      return app.jobTitle ? normalizeText(app.jobTitle) : null;
    case 'status':
      return STATUSES.indexOf(app.status);
    case 'interview':
      return time(app.interviewAt);
    case 'match':
      return app.matchScore ?? null;
    case 'updated':
      return time(app.updatedAt);
  }
};

/** Stable sort; empty values (no date, no score yet) always go last. */
export const sortApplications = (
  apps: Application[],
  key: SortKey,
  dir: SortDir,
) => {
  const sign = dir === 'asc' ? 1 : -1;
  return apps
    .map((app, index) => ({ app, index, value: sortValue(app, key) }))
    .sort((a, b) => {
      if (a.value === b.value) return a.index - b.index;
      if (a.value === null) return 1;
      if (b.value === null) return -1;
      return (a.value < b.value ? -1 : 1) * sign;
    })
    .map(({ app }) => app);
};
