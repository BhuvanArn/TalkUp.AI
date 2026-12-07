import { iconMap } from '@/components/atoms/icon/icon-map';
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
import { useEffect, useId, useState } from 'react';
import { useTranslation } from 'react-i18next';

const INTERVIEW_LABEL_KEYS = {
  week: 'applications.toolbar.interviewOptions.week',
  month: 'applications.toolbar.interviewOptions.month',
  none: 'applications.toolbar.interviewOptions.none',
  past: 'applications.toolbar.interviewOptions.past',
} as const satisfies Record<InterviewFilter, ParseKeys<'app'>>;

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
  const ClearIcon = iconMap.times;

  // Follow the URL when it changes from outside (back button, "clear all").
  useEffect(() => {
    setDraft((current) =>
      current.trim() === (search.q ?? '') ? current : (search.q ?? ''),
    );
  }, [search.q]);

  const updateQuery = (value: string) => {
    setDraft(value);
    onSearchChange({ q: value.trim() || undefined });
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

  const viewButton = (value: ApplicationsView, labelKey: ParseKeys<'app'>) => (
    <button
      type="button"
      aria-pressed={view === value}
      onClick={() =>
        onSearchChange({ view: value === 'board' ? undefined : value })
      }
      className={`text-button-m focus-ring inline-flex h-[34px] cursor-pointer items-center rounded-md px-3.5 transition-colors ${
        view === value
          ? 'bg-surface-raised text-text'
          : 'text-text-weak hover:text-text'
      }`}
    >
      {t(labelKey)}
    </button>
  );

  return (
    <div className="mb-4 flex flex-wrap items-center gap-2">
      <div
        role="group"
        aria-label={t('applications.toolbar.view')}
        className="border-border-input bg-background rounded-button inline-flex border p-0.5"
      >
        {viewButton('board', 'applications.toolbar.board')}
        {viewButton('table', 'applications.toolbar.table')}
      </div>

      {showFilters && (
        <>
          <div className="border-border-input bg-background rounded-button focus-within:border-accent focus-within:ring-accent flex h-10 min-w-0 flex-[1_1_16rem] items-center gap-2 border px-3 focus-within:ring-1 sm:max-w-[20rem]">
            <SearchIcon
              size={14}
              aria-hidden="true"
              className="text-text-weaker shrink-0"
            />
            <input
              type="search"
              value={draft}
              onChange={(event) => updateQuery(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Escape' && draft) {
                  event.preventDefault();
                  updateQuery('');
                }
              }}
              placeholder={t('applications.toolbar.search')}
              aria-label={t('applications.toolbar.search')}
              className="text-body-m text-text placeholder:text-text-weakest min-w-0 flex-1 bg-transparent outline-none [&::-webkit-search-cancel-button]:hidden"
            />
            {draft && (
              <button
                type="button"
                onClick={() => updateQuery('')}
                aria-label={t('applications.toolbar.clearSearch')}
                className="text-text-weaker hover:text-text focus-ring -mr-1.5 flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-md"
              >
                <ClearIcon size={16} aria-hidden="true" />
              </button>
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
