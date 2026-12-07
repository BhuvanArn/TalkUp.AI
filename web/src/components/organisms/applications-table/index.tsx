import { Highlight } from '@/components/atoms/highlight';
import { iconMap } from '@/components/atoms/icon/icon-map';
import { STATUS_LABEL_KEYS } from '@/components/molecules/application-card';
import { useLocale } from '@/hooks/i18n/useLocale';
import { firstDir, sortApplications } from '@/services/applications/filters';
import type { SortDir, SortKey } from '@/services/applications/filters';
import type {
  Application,
  ApplicationStatus,
} from '@/services/applications/types';
import { format, isValid } from 'date-fns';
import type { ParseKeys } from 'i18next';
import { useTranslation } from 'react-i18next';

/** Pastel pills: each `*-active` text holds 4.5:1 on its `*-weak` fill in
 * both themes, so no dark override is needed. */
const PILL_CLASSES: Record<ApplicationStatus, string> = {
  sent: 'bg-accent-weaker text-accent-hover',
  interview: 'bg-warning-weak text-warning-active',
  accepted: 'bg-success-weak text-success-active',
  rejected: 'bg-error-weak text-error-active',
};

const COLUMNS: { key: SortKey; labelKey: ParseKeys<'app'> }[] = [
  { key: 'company', labelKey: 'applications.table.company' },
  { key: 'role', labelKey: 'applications.table.role' },
  { key: 'status', labelKey: 'applications.table.status' },
  { key: 'interview', labelKey: 'applications.table.interview' },
  { key: 'match', labelKey: 'applications.table.match' },
  { key: 'updated', labelKey: 'applications.table.updated' },
];

const DAY = 24 * 60 * 60 * 1000;

interface ApplicationsTableProps {
  applications: Application[];
  sortKey: SortKey;
  sortDir: SortDir;
  onSortChange: (key: SortKey, dir: SortDir) => void;
  /** Search text, marked in the company and role. */
  query?: string;
  onOpenTraining: (applicationId: string) => void;
}

export const StatusPill = ({ status }: { status: ApplicationStatus }) => {
  const { t } = useTranslation('app');
  return (
    <span
      className={`text-body-s inline-flex items-center rounded-full px-2 py-0.5 whitespace-nowrap ${PILL_CLASSES[status]}`}
    >
      {t(STATUS_LABEL_KEYS[status])}
    </span>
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
}: ApplicationsTableProps) => {
  const { t } = useTranslation('app');
  const { dateFnsLocale, intlLocale } = useLocale();
  const rows = sortApplications(applications, sortKey, sortDir);
  const SortIcon = iconMap['caret-up-down'];
  const UpIcon = iconMap['arrow-up'];
  const DownIcon = iconMap['arrow-down'];

  const percent = new Intl.NumberFormat(intlLocale, { style: 'percent' });
  const relative = new Intl.RelativeTimeFormat(intlLocale, {
    numeric: 'auto',
    style: 'short',
  });
  const now = Date.now();

  const formatDate = (iso: string | null) => {
    if (!iso) return null;
    const date = new Date(iso);
    return isValid(date)
      ? format(date, 'd MMM yyyy', { locale: dateFnsLocale })
      : null;
  };

  const ago = (iso: string) => {
    const time = new Date(iso).getTime();
    if (Number.isNaN(time)) return '';
    const days = Math.round((time - now) / DAY);
    if (Math.abs(days) >= 365) {
      return relative.format(Math.round(days / 365), 'year');
    }
    if (Math.abs(days) >= 30) {
      return relative.format(Math.round(days / 30), 'month');
    }
    return relative.format(days, 'day');
  };

  const none = (
    <>
      <span aria-hidden="true">—</span>
      <span className="sr-only">{t('applications.table.none')}</span>
    </>
  );

  const interviewCell = (app: Application) => {
    const date = formatDate(app.interviewAt);
    if (date) return date;
    if (app.status === 'interview') {
      return (
        <span className="text-text-weak">
          {t('applications.table.interviewNotSet')}
        </span>
      );
    }
    return none;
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
            {rows.map((app) => (
              <tr
                key={app.applicationId}
                className="even:bg-surface hover:bg-surface-hover"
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
                <td className="h-10 max-w-[22rem] truncate px-4">
                  <Highlight text={role(app)} query={query} />
                </td>
                <td className="h-10 px-4">
                  <StatusPill status={app.status} />
                </td>
                <td className="h-10 px-4 whitespace-nowrap">
                  {interviewCell(app)}
                </td>
                <td className="h-10 px-4 whitespace-nowrap">
                  {app.matchScore === null
                    ? none
                    : percent.format(app.matchScore / 100)}
                </td>
                <td className="text-text-weak h-10 px-4 whitespace-nowrap">
                  {ago(app.updatedAt)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <ul className="border-border rounded-card divide-border divide-y border md:hidden">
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
                <span className="justify-self-end">
                  <StatusPill status={app.status} />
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
