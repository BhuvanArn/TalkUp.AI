import { IconAction } from '@/components/atoms/icon-action';
import { iconMap } from '@/components/atoms/icon/icon-map';
import { SwitchButton } from '@/components/atoms/switch-button';
import { STATUS_LABEL_KEYS } from '@/components/molecules/application-card';
import { FilterMenu } from '@/components/molecules/filter-menu';
import {
  INTERVIEW_FILTERS,
  STATUSES,
  activeFacets,
  joinList,
  matchesInterview,
  splitList,
  statusesOf,
} from '@/services/applications/filters';
import type {
  ApplicationsSearch,
  ApplicationsView,
  InterviewFilter,
} from '@/services/applications/filters';
import type { Application } from '@/services/applications/types';
import type { ParseKeys } from 'i18next';
import { useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

const INTERVIEW_LABEL_KEYS = {
  week: 'applications.toolbar.interviewOptions.week',
  month: 'applications.toolbar.interviewOptions.month',
  none: 'applications.toolbar.interviewOptions.none',
  past: 'applications.toolbar.interviewOptions.past',
} as const satisfies Record<InterviewFilter, ParseKeys<'app'>>;

/** Wait for a pause in typing before writing the search to the URL: each URL
 * change reruns the route's auth check, one request per keystroke otherwise. */
export const SEARCH_DEBOUNCE_MS = 250;

interface ApplicationsToolbarProps {
  /** Every application, unfiltered: the filter options and counts come from it. */
  applications: Application[];
  search: ApplicationsSearch;
  onSearchChange: (patch: Partial<ApplicationsSearch>) => void;
  /** Search and filters only help from a few applications (Figma Ap2). */
  showFilters: boolean;
}

/**
 * Toolbar above the applications (Figma Ap3 + Ap4): Board / Table toggle,
 * search, and the Status, Company and Interview date filters. Every control
 * writes to the URL through `onSearchChange`.
 */
export const ApplicationsToolbar = ({
  applications,
  search,
  onSearchChange,
  showFilters,
}: ApplicationsToolbarProps) => {
  const { t } = useTranslation('app');
  const view: ApplicationsView = search.view ?? 'board';
  const [draft, setDraft] = useState(search.q ?? '');
  const [filtersOpen, setFiltersOpen] = useState(false);
  const filtersId = useId();
  const SearchIcon = iconMap.search;

  // The last value this toolbar wrote, to tell its own echo from a change made
  // elsewhere (back button, "Clear all").
  const writtenRef = useRef(search.q);
  const timerRef = useRef<ReturnType<typeof setTimeout>>(undefined);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (search.q === writtenRef.current) return;
    writtenRef.current = search.q;
    clearTimeout(timerRef.current);
    setDraft(search.q ?? '');
  }, [search.q]);

  useEffect(() => () => clearTimeout(timerRef.current), []);

  const writeQuery = (value: string) => {
    clearTimeout(timerRef.current);
    const q = value.trim() || undefined;
    if (q === writtenRef.current) return;
    writtenRef.current = q;
    onSearchChange({ q });
  };

  const updateQuery = (value: string, { now = false } = {}) => {
    setDraft(value);
    if (now) {
      writeQuery(value);
      return;
    }
    clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => writeQuery(value), SEARCH_DEBOUNCE_MS);
  };

  const now = new Date();
  const countBy = (keep: (app: Application) => boolean) =>
    applications.filter(keep).length;

  const statusOptions = STATUSES.map((status) => ({
    value: status,
    label: t(STATUS_LABEL_KEYS[status]),
    count: countBy((app) => app.status === status),
  }));

  const companyCounts = new Map<string, number>();
  for (const app of applications) {
    if (app.companyName) {
      companyCounts.set(
        app.companyName,
        (companyCounts.get(app.companyName) ?? 0) + 1,
      );
    }
  }
  const companyOptions = [...companyCounts.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([company, count]) => ({ value: company, label: company, count }));

  const interviewOptions = INTERVIEW_FILTERS.map((filter) => ({
    value: filter,
    label: t(INTERVIEW_LABEL_KEYS[filter]),
    count: countBy((app) => matchesInterview(app, filter, now)),
  }));

  const statuses = statusesOf(search);
  const companies = splitList(search.company);
  const filterCount = activeFacets(search).filter(
    (facet) => facet !== 'q',
  ).length;
  const summary = (label: string, count: number) =>
    t('applications.toolbar.selected', { label, count });

  return (
    <div className="mb-4 flex flex-wrap items-center gap-2">
      {/* Phones show a status track, not columns or a table (backlog M1). */}
      <div className="max-md:hidden">
        <SwitchButton
          size="md"
          label={t('applications.toolbar.view')}
          leftLabel={t('applications.toolbar.board')}
          rightLabel={t('applications.toolbar.table')}
          activeView={view === 'board' ? 'left' : 'right'}
          onSwitch={(side) =>
            onSearchChange({ view: side === 'left' ? undefined : 'table' })
          }
        />
      </div>

      {showFilters && (
        <>
          <div className="relative flex min-w-0 flex-[1_1_16rem] items-center sm:max-w-[20rem]">
            <SearchIcon
              size={14}
              aria-hidden="true"
              className="text-text-weaker pointer-events-none absolute left-3"
            />
            <input
              ref={inputRef}
              type="search"
              value={draft}
              onChange={(event) => updateQuery(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Escape' && draft) {
                  event.preventDefault();
                  updateQuery('', { now: true });
                }
              }}
              placeholder={t('applications.toolbar.search')}
              aria-label={t('applications.toolbar.search')}
              className="border-border-input bg-background text-body-m text-text placeholder:text-text-weakest rounded-button focus:ring-accent h-10 w-full min-w-0 border pr-10 pl-9 transition-colors focus:border-transparent focus:ring-2 focus:outline-none [&::-webkit-search-cancel-button]:hidden"
            />
            {draft && (
              <IconAction
                icon="times"
                size="sm"
                ariaLabel={t('applications.toolbar.clearSearch')}
                onClick={() => {
                  updateQuery('', { now: true });
                  // The button goes away with the text: keep focus in the field.
                  inputRef.current?.focus();
                }}
                className="absolute right-2 h-7 w-7"
              />
            )}
          </div>

          {/* Phones: one "Filters" button folds the three menus away. */}
          <button
            type="button"
            aria-expanded={filtersOpen}
            aria-controls={filtersId}
            onClick={() => setFiltersOpen((open) => !open)}
            className={`text-button-m focus-ring inline-flex h-10 cursor-pointer items-center gap-2 rounded-button border px-3 sm:hidden ${
              filterCount > 0
                ? 'border-accent bg-accent-weaker text-text'
                : 'border-border-input bg-background text-text'
            }`}
          >
            {filterCount > 0
              ? summary(t('applications.toolbar.filters'), filterCount)
              : t('applications.toolbar.filters')}
          </button>

          <div
            id={filtersId}
            className={`w-full flex-wrap gap-2 sm:flex sm:w-auto ${
              filtersOpen ? 'flex' : 'hidden'
            }`}
          >
            <FilterMenu
              label={t('applications.toolbar.status')}
              options={statusOptions}
              selected={statuses}
              onChange={(next) => onSearchChange({ status: joinList(next) })}
              clearLabel={t('applications.toolbar.clear')}
              selectedSummary={summary(
                t('applications.toolbar.status'),
                statuses.length,
              )}
            />
            <FilterMenu
              label={t('applications.toolbar.company')}
              options={companyOptions}
              selected={companies}
              onChange={(next) => onSearchChange({ company: joinList(next) })}
              clearLabel={t('applications.toolbar.clear')}
              selectedSummary={summary(
                t('applications.toolbar.company'),
                companies.length,
              )}
            />
            <FilterMenu
              label={t('applications.toolbar.interview')}
              options={interviewOptions}
              multiple={false}
              selected={search.interview ? [search.interview] : []}
              onChange={(next) =>
                onSearchChange({
                  interview: next[0] as InterviewFilter | undefined,
                })
              }
              clearLabel={t('applications.toolbar.clear')}
              selectedSummary={
                search.interview
                  ? t(INTERVIEW_LABEL_KEYS[search.interview])
                  : undefined
              }
            />
          </div>
        </>
      )}
    </div>
  );
};

export default ApplicationsToolbar;
