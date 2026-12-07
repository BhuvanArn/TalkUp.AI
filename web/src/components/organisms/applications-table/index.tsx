import { Highlight } from '@/components/atoms/highlight';
import { iconMap } from '@/components/atoms/icon/icon-map';
import { Tooltip } from '@/components/atoms/tooltip';
import { STATUS_LABEL_KEYS } from '@/components/molecules/application-card';
import { useLocale } from '@/hooks/i18n/useLocale';
import { firstDir, sortApplications } from '@/services/applications/filters';
import type { SortDir, SortKey } from '@/services/applications/filters';
import type {
  Application,
  ApplicationStatus,
} from '@/services/applications/types';
import { formatPercent } from '@/utils/formatPercent';
import { formatRelativeDate } from '@/utils/time';
import { format, isSameYear, isValid } from 'date-fns';
import type { ParseKeys } from 'i18next';
import { useRef } from 'react';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

/** Same marks as the sidebar and the board columns: the colour is a small
 * dot, the word stays in the text colour. `sent` has its own token so the
 * organization view does not paint it the same green as `accepted`. */
const STATUS_DOT_CLASS: Record<ApplicationStatus, string> = {
  sent: 'bg-status-sent',
  interview: 'bg-warning',
  accepted: 'bg-success',
  rejected: 'bg-error',
};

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

/**
 * The date input yields a bare `YYYY-MM-DD`; build a LOCAL date so the stored
 * ISO is the calendar day picked (same as the card and the roadmap pill).
 */
const dateInputToIso = (value: string): string => {
  const [year, month, day] = value.split('-').map(Number);
  return new Date(year, month - 1, day).toISOString();
};

/**
 * Calendar button in an empty interview cell (piste C). A transparent date
 * input covers the icon, so a click opens the native picker. Always shown for
 * an application in the Interview column, where the date is really missing;
 * for a sent one, only while its row is hovered or the button has focus, and
 * never on touch screens (no hover to reveal it).
 */
const AddInterviewDate = ({
  app,
  onChange,
}: {
  app: Application;
  onChange: (applicationId: string, interviewAt: string) => void;
}) => {
  const { t } = useTranslation('app');
  const inputRef = useRef<HTMLInputElement>(null);
  const CalendarPlus = iconMap['calendar-plus'];
  const label =
    app.status === 'interview'
      ? t('applications.table.interviewToSet')
      : t('applications.table.interviewAdd');
  // showPicker() must run inside the click gesture; without it, clicking the
  // input still opens the picker.
  const openPicker = () => {
    try {
      inputRef.current?.showPicker?.();
    } catch {
      // The input has focus anyway.
    }
  };
  return (
    <Tooltip content={label}>
      {(trigger) => (
        <label
          onClick={openPicker}
          className={`text-text-weakest hover:text-accent hover:bg-accent-weak has-[:focus-visible]:ring-accent relative -ml-2 inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-md align-middle has-[:focus-visible]:ring-2 ${
            app.status === 'interview'
              ? ''
              : 'opacity-0 group-hover:opacity-100 has-[:focus-visible]:opacity-100 [@media(hover:none)]:hidden'
          }`}
        >
          <CalendarPlus size={16} aria-hidden="true" />
          <input
            ref={inputRef}
            type="date"
            aria-label={label}
            {...trigger}
            className="absolute inset-0 cursor-pointer opacity-0"
            onChange={(event) => {
              if (event.target.value) {
                onChange(app.applicationId, dateInputToIso(event.target.value));
              }
            }}
          />
        </label>
      )}
    </Tooltip>
  );
};

/** Icon in place of a score that is not coming (piste C): the tooltip says
 * why and where to retry. Focusable so keyboard users reach the tooltip. */
const MatchUnavailable = () => {
  const { t } = useTranslation('app');
  const InfoIcon = iconMap.info;
  return (
    <Tooltip content={t('applications.table.matchFailedHint')}>
      {(trigger) => (
        <span
          role="img"
          tabIndex={0}
          aria-label={t('applications.table.matchFailed')}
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

  const interviewCell = (app: Application) => {
    const date = formatDate(app.interviewAt);
    if (date) return date;
    if (app.status === 'interview' || app.status === 'sent') {
      return <AddInterviewDate app={app} onChange={onInterviewAtChange} />;
    }
    return none;
  };

  // The score is generated in the background after creation: a bar the size
  // of the number pulses while it comes (still under reduced motion), and the
  // number takes its exact place once it lands.
  const matchCell = (app: Application) => {
    if (app.matchScore !== null)
      return formatPercent(app.matchScore, intlLocale);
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
    app.companyName ?? t('applications.card.unknownCompany');
  const role = (app: Application) =>
    app.jobTitle ?? t('applications.card.unknownRole');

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
            {rows.map((app) => (
              <tr
                key={app.applicationId}
                className="group even:bg-surface hover:bg-surface-hover"
              >
                <td className="h-10 px-2 whitespace-nowrap">
                  <button
                    type="button"
                    onClick={() => onOpenTraining(app.applicationId)}
                    className="focus-ring hover:text-accent-hover inline-flex min-h-8 cursor-pointer items-center rounded-md px-2 text-left font-semibold hover:underline hover:underline-offset-[3px]"
                  >
                    <Highlight text={company(app)} query={query} />
                  </button>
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
            ))}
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
          return (
            <li key={app.applicationId}>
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
