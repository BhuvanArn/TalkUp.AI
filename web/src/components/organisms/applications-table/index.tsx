import { Highlight } from '@/components/atoms/highlight';
import { iconMap } from '@/components/atoms/icon/icon-map';
import { Tooltip } from '@/components/atoms/tooltip';
import { AddInterviewDate } from '@/components/molecules/add-interview-date';
import {
  STATUS_DOT_CLASS,
  STATUS_LABEL_KEYS,
} from '@/components/molecules/application-card';
import {
  TaliChangedTag,
  taliMarkClass,
} from '@/components/molecules/tali-changed-tag';
import { useLocale } from '@/hooks/i18n/useLocale';
import { firstDir, sortApplications } from '@/services/applications/filters';
import type { SortDir, SortKey } from '@/services/applications/filters';
import type {
  Application,
  ApplicationStatus,
} from '@/services/applications/types';
import { useTaliChangeLookup } from '@/stores/useTaliChangesStore';
import { applicationName, applicationSubtitle } from '@/utils/applicationName';
import { formatPercent } from '@/utils/formatPercent';
import { formatRelativeDate } from '@/utils/time';
import { format, isSameYear, isValid } from 'date-fns';
import type { ParseKeys } from 'i18next';
import { type ReactNode, useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';

const COLUMNS: { key: SortKey; labelKey: ParseKeys<'app'> }[] = [
  { key: 'company', labelKey: 'applications.table.company' },
  { key: 'role', labelKey: 'applications.table.role' },
  { key: 'status', labelKey: 'applications.table.status' },
  { key: 'interview', labelKey: 'applications.table.interview' },
  { key: 'match', labelKey: 'applications.table.match' },
  { key: 'updated', labelKey: 'applications.table.updated' },
];

interface ApplicationsTableProps {
  applications: Application[];
  sortKey: SortKey;
  sortDir: SortDir;
  onSortChange: (key: SortKey, dir: SortDir) => void;
  /** Search text, marked in the company and role. */
  query?: string;
  onOpenTraining: (applicationId: string) => void;
  /** Sets the interview date from the calendar button of an empty cell. */
  onInterviewAtChange: (applicationId: string, interviewAt: string) => void;
  /** Shown in place of the rows when `applications` is empty (no result). */
  emptyState?: ReactNode;
}

const StatusLabel = ({ status }: { status: ApplicationStatus }) => {
  const { t } = useTranslation('app');
  return (
    <span className="inline-flex items-center gap-2 whitespace-nowrap">
      <span
        aria-hidden="true"
        className={`h-2 w-2 shrink-0 rounded-full ${STATUS_DOT_CLASS[status]}`}
      />
      {t(STATUS_LABEL_KEYS[status])}
    </span>
  );
};

/** Icon in place of a score that is not coming (piste C): the tooltip says
 * why and where to retry. Focusable so keyboard users reach the tooltip. The
 * hint is the name itself (it starts with "No score"), not a description, so
 * screen readers read it once. */
const MatchUnavailable = () => {
  const { t } = useTranslation('app');
  const InfoIcon = iconMap.info;
  return (
    <Tooltip content={t('applications.table.matchFailedHint')} describe={false}>
      {(trigger) => (
        <span
          role="img"
          tabIndex={0}
          aria-label={t('applications.table.matchFailedHint')}
          {...trigger}
          className="focus-ring text-text-weakest -ml-2 inline-flex h-8 w-8 items-center justify-center rounded-md align-middle"
        >
          <InfoIcon size={16} aria-hidden="true" />
        </span>
      )}
    </Tooltip>
  );
};

/**
 * Table view of the applications (Figma Ap4): one 40 px row per application,
 * sortable by any column, newest update first by default. Below `md` it turns
 * into a list (company, role, status, interview date). The company opens the
 * application's preparation path.
 */
export const ApplicationsTable = ({
  applications,
  sortKey,
  sortDir,
  onSortChange,
  query,
  onOpenTraining,
  onInterviewAtChange,
  emptyState,
}: ApplicationsTableProps) => {
  // Rows Tali changed, while its conversation is open.
  const taliChange = useTaliChangeLookup();
  const { t } = useTranslation('app');
  const { dateFnsLocale, intlLocale } = useLocale();
  const rows = sortApplications(applications, sortKey, sortDir);
  const SortIcon = iconMap['caret-up-down'];
  const UpIcon = iconMap['arrow-up'];
  const DownIcon = iconMap['arrow-down'];

  const formatDate = (iso: string | null) => {
    if (!iso) return null;
    const date = new Date(iso);
    // The year only when it is not this one: "10 Dec", but "1 Jan 2027".
    return isValid(date)
      ? format(date, isSameYear(date, new Date()) ? 'd MMM' : 'd MMM yyyy', {
          locale: dateFnsLocale,
        })
      : null;
  };

  // Same wording as the rest of the app ("5h ago", "3d ago", "Dec 1").
  const ago = (iso: string) => {
    const date = new Date(iso);
    return isValid(date) ? formatRelativeDate(date) : '';
  };

  // An empty value is an empty cell; screen readers still hear "None".
  const none = <span className="sr-only">{t('applications.table.none')}</span>;

  // Once a date is set from the row's button, the button gives way to the
  // date: the focus goes to the date in the same cell instead of the page.
  const focusDateOf = useRef<string | null>(null);
  useEffect(() => {
    const id = focusDateOf.current;
    if (!id) return;
    const date = document.querySelector<HTMLElement>(
      `[data-interview-date="${id}"]`,
    );
    if (!date) return;
    focusDateOf.current = null;
    date.focus();
  });

  const interviewCell = (app: Application) => {
    const date = formatDate(app.interviewAt);
    if (date) {
      return (
        // Focusable by script only (no tab stop): the target above.
        <span
          tabIndex={-1}
          data-interview-date={app.applicationId}
          className="rounded-sm focus-ring"
        >
          {date}
        </span>
      );
    }
    if (app.status === 'interview' || app.status === 'sent') {
      return (
        <AddInterviewDate
          label={
            app.status === 'interview'
              ? t('applications.table.interviewToSet')
              : t('applications.table.interviewAdd')
          }
          // Only an Interview application really misses its date: always
          // shown there, revealed on hover for a sent one.
          revealOnHover={app.status === 'sent'}
          onChange={(iso) => {
            focusDateOf.current = app.applicationId;
            onInterviewAtChange(app.applicationId, iso);
          }}
        />
      );
    }
    return none;
  };

  // The score is generated in the background after creation: a bar the size
  // of the number pulses while it comes (static under reduced motion), and the
  // number takes its exact place once it lands.
  const matchCell = (app: Application) => {
    if (app.matchScore !== null) {
      return formatPercent(app.matchScore, intlLocale);
    }
    if (app.matchScoreStatus === 'failed') return <MatchUnavailable />;
    return (
      <>
        <span
          aria-hidden="true"
          className="bg-border-input inline-block h-2.5 w-9 rounded-full align-[-1px] motion-safe:animate-pulse"
        />
        <span className="sr-only">{t('applications.table.matchPending')}</span>
      </>
    );
  };

  const company = (app: Application) =>
    applicationName(app) ?? t('applications.card.unknownCompany');
  // Once renamed, the role cell leads with the company, which the first
  // column no longer shows.
  const role = (app: Application) =>
    applicationSubtitle(app, t('applications.card.unknownRole'));

  return (
    <>
      <div className="border-border rounded-card hidden overflow-x-auto border md:block">
        <table className="w-full border-separate border-spacing-0">
          <thead>
            <tr>
              {COLUMNS.map(({ key, labelKey }) => {
                const isActive = key === sortKey;
                const Icon = !isActive
                  ? SortIcon
                  : sortDir === 'asc'
                    ? UpIcon
                    : DownIcon;
                return (
                  <th
                    key={key}
                    scope="col"
                    aria-sort={
                      isActive
                        ? sortDir === 'asc'
                          ? 'ascending'
                          : 'descending'
                        : undefined
                    }
                    className="bg-surface-raised h-10 px-2 text-left whitespace-nowrap"
                  >
                    <button
                      type="button"
                      onClick={() =>
                        onSortChange(
                          key,
                          isActive
                            ? sortDir === 'asc'
                              ? 'desc'
                              : 'asc'
                            : firstDir(key),
                        )
                      }
                      className={`text-body-s focus-ring inline-flex h-8 cursor-pointer items-center gap-1 rounded-md px-2 font-semibold ${
                        isActive
                          ? 'text-text'
                          : 'text-text-weak hover:text-text'
                      }`}
                    >
                      {t(labelKey)}
                      <Icon
                        size={12}
                        aria-hidden="true"
                        className={isActive ? 'text-text' : 'text-text-weaker'}
                      />
                    </button>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody className="text-body-m text-text tabular-nums">
            {rows.length === 0 && emptyState && (
              <tr>
                <td colSpan={COLUMNS.length}>{emptyState}</td>
              </tr>
            )}
            {rows.map((app) => {
              const change = taliChange('application', app.applicationId);
              return (
                <tr
                  key={app.applicationId}
                  className={`group even:bg-surface hover:bg-surface-hover ${taliMarkClass(
                    change,
                    'inset',
                  )}`}
                >
                  <td className="h-10 px-2 whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => onOpenTraining(app.applicationId)}
                      className="focus-ring hover:text-accent-hover inline-flex min-h-8 cursor-pointer items-center rounded-md px-2 text-left font-semibold hover:underline hover:underline-offset-[3px]"
                    >
                      {/* One inline child: as flex items, the marks and the
                        text around them would lose their spaces. */}
                      <span>
                        <Highlight text={company(app)} query={query} />
                      </span>
                    </button>
                    {change && (
                      <TaliChangedTag
                        kind="application"
                        change={change}
                        className="px-2 pb-1"
                      />
                    )}
                  </td>
                  <td className="text-text-weak h-10 max-w-[22rem] truncate px-4">
                    <Highlight text={role(app)} query={query} />
                  </td>
                  <td className="h-10 px-4">
                    <StatusLabel status={app.status} />
                  </td>
                  <td className="h-10 px-4 whitespace-nowrap">
                    {interviewCell(app)}
                  </td>
                  <td className="h-10 px-4 whitespace-nowrap">
                    {matchCell(app)}
                  </td>
                  <td className="text-text-weak h-10 px-4 whitespace-nowrap">
                    {ago(app.updatedAt)}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {rows.length === 0 && emptyState && (
        <div className="border-border rounded-card border md:hidden">
          {emptyState}
        </div>
      )}
      <ul
        className={`border-border rounded-card divide-border divide-y border md:hidden ${
          rows.length === 0 ? 'hidden' : ''
        }`}
      >
        {rows.map((app) => {
          const date = formatDate(app.interviewAt);
          const change = taliChange('application', app.applicationId);
          return (
            <li
              key={app.applicationId}
              className={taliMarkClass(change, 'inset')}
            >
              {change && (
                <TaliChangedTag
                  kind="application"
                  change={change}
                  className="px-3 pt-2.5"
                />
              )}
              <button
                type="button"
                onClick={() => onOpenTraining(app.applicationId)}
                className="focus-ring hover:bg-surface-hover grid w-full cursor-pointer grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-0.5 rounded-card px-3 py-2.5 text-left"
              >
                <span className="text-body-m text-text truncate font-semibold">
                  <Highlight text={company(app)} query={query} />
                </span>
                <span className="text-body-s text-text justify-self-end">
                  <StatusLabel status={app.status} />
                </span>
                <span className="text-body-s text-text-weak truncate">
                  <Highlight text={role(app)} query={query} />
                </span>
                <span className="text-body-s text-text-weak justify-self-end whitespace-nowrap">
                  {date ?? ''}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </>
  );
};

export default ApplicationsTable;
