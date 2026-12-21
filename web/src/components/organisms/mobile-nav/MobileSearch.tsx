import { Icon } from '@/components/atoms/icon';
import {
  STATUS_DOT_CLASS,
  STATUS_LABEL_KEYS,
} from '@/components/molecules/application-card';
import { filterApplications } from '@/services/applications/filters';
import { useApplications } from '@/services/applications/hooks';
import { applicationName } from '@/utils/applicationName';
import { Link } from '@tanstack/react-router';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

/**
 * The phone's search (backlog M1): a full-screen dialog over the app that
 * finds an application by company, title or name, and opens it. A modal
 * `<dialog>`, so the page behind is out of reach and Escape closes it.
 */
export const MobileSearch = ({ onClose }: { onClose: () => void }) => {
  const { t } = useTranslation(['app', 'common']);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState('');
  const { data, isLoading, isError } = useApplications();
  const applications = data ?? [];
  // A failed refetch keeps the cached list: search it rather than show the
  // error over results.
  const loadFailed = isError && !data;

  // No close() on unmount: leaving the page takes the dialog out of the top
  // layer, and a close() there would fire `close` (and onClose) after the
  // fact, which also shuts it at once under StrictMode's double mount.
  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal?.();
    // After showModal, which focuses the first button: typing comes next.
    inputRef.current?.focus();
  }, []);

  const close = () => dialogRef.current?.close();
  const q = query.trim();
  const hits = q ? filterApplications(applications, { q }) : [];

  return (
    <dialog
      ref={dialogRef}
      onClose={onClose}
      aria-label={t('mobileNav.search.label')}
      className="m-0 h-dvh max-h-none w-full max-w-none bg-background p-0 text-text backdrop:bg-transparent"
    >
      <div className="flex h-14 items-center gap-1 border-b border-border bg-surface-sidebar pr-4 pl-1">
        <button
          type="button"
          onClick={close}
          aria-label={t('mobileNav.search.close')}
          className="focus-ring flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-button text-idle hover:bg-surface-sidebar-hover"
        >
          <Icon icon="arrow-left" size="md" />
        </button>
        <input
          ref={inputRef}
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder={t('applications.toolbar.search')}
          aria-label={t('applications.toolbar.search')}
          // 16 px: iOS zooms into a smaller field.
          className="text-body-l h-10 min-w-0 flex-1 rounded-button border border-border-input bg-background px-3 text-text placeholder:text-text-weakest focus:border-transparent focus:ring-2 focus:ring-accent focus:outline-none"
        />
      </div>

      <div className="flex flex-col gap-2 p-4">
        {/* Until the list is there, "0 results out of 0" would be a lie. */}
        <p aria-live="polite" className="text-body-s text-text-weaker">
          {isLoading
            ? t('common:status.loading')
            : loadFailed
              ? t('applications.loadError')
              : q
                ? t('mobileNav.search.count', {
                    count: hits.length,
                    total: applications.length,
                  })
                : t('mobileNav.search.hint')}
        </p>
        {hits.length > 0 && (
          <ul className="flex flex-col">
            {hits.map((app) => {
              const name =
                applicationName(app) ?? t('applications.card.unknownCompany');
              return (
                <li key={app.applicationId}>
                  <Link
                    to="/applications/$applicationId/roadmap"
                    params={{ applicationId: app.applicationId }}
                    onClick={close}
                    className="focus-ring flex min-h-14 items-center gap-3 rounded-button px-2 py-2 hover:bg-surface-sidebar-hover"
                  >
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="text-body-m truncate font-semibold text-text">
                        {name}
                      </span>
                      {app.jobTitle && app.jobTitle !== name && (
                        <span className="text-body-s truncate text-text-weaker">
                          {app.jobTitle}
                        </span>
                      )}
                    </span>
                    <span className="text-body-s flex shrink-0 items-center gap-1.5 text-text-weak">
                      <span
                        aria-hidden="true"
                        className={`size-2 rounded-full ${STATUS_DOT_CLASS[app.status]}`}
                      />
                      {t(STATUS_LABEL_KEYS[app.status])}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </dialog>
  );
};
