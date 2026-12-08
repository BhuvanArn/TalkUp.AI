import { Highlight } from '@/components/atoms/highlight';
import { iconMap } from '@/components/atoms/icon/icon-map';
import {
  STATUS_DOT_CLASS,
  STATUS_LABEL_KEYS,
} from '@/components/molecules/application-card';
import { useDismiss } from '@/hooks/ui/useDismiss';
import { matchesQuery } from '@/services/applications/filters';
import type { Application } from '@/services/applications/types';
import { applicationName } from '@/utils/applicationName';
import { Link } from '@tanstack/react-router';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import { useTranslation } from 'react-i18next';

interface ApplicationPickerProps {
  applications: Application[];
  /** The application whose pages are open, if any. */
  currentId?: string;
  onSelect: (applicationId: string) => void;
}

/**
 * Sidebar selector of the open application (Figma Ap2), used once the list
 * would grow too long. A button shows the open application; it unfolds a
 * search field over the list of applications (a combobox: arrows move, Enter
 * opens, Escape folds it back). The panel unfolds in the sidebar's flow rather
 * than floating, so the sidebar's scroll area never clips it.
 */
export const ApplicationPicker = ({
  applications,
  currentId,
  onSelect,
}: ApplicationPickerProps) => {
  const { t } = useTranslation('app');
  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const panelId = useId();
  const listId = useId();
  const optionId = (index: number) => `${listId}-option-${index}`;
  const CaretIcon = iconMap['caret-up-down'];
  const SearchIcon = iconMap.search;
  const CheckIcon = iconMap.check;

  const current = applications.find((app) => app.applicationId === currentId);
  const nameOf = (app: Application) =>
    applicationName(app) ?? t('sidebar.applicationFallback');
  const results = useMemo(
    () => applications.filter((app) => matchesQuery(app, query)),
    [applications, query],
  );
  const hasQuery = query.trim() !== '';
  const resultsText = t('sidebar.picker.results', {
    shown: results.length,
    total: applications.length,
  });
  const noResultText = t('sidebar.picker.noResult', { query: query.trim() });

  const close = (refocus: boolean) => {
    setIsOpen(false);
    setQuery('');
    if (refocus) buttonRef.current?.focus();
  };

  useDismiss(rootRef, isOpen, (cause) => {
    const active = document.activeElement;
    close(
      cause === 'escape' &&
        (!active ||
          active === document.body ||
          !!rootRef.current?.contains(active)),
    );
  });

  // Open on the open application, so Enter right away keeps it.
  const open = () => {
    setActiveIndex(
      Math.max(
        0,
        applications.findIndex((app) => app.applicationId === currentId),
      ),
    );
    setIsOpen(true);
  };

  useEffect(() => {
    if (isOpen) inputRef.current?.focus();
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    document
      .getElementById(`${listId}-option-${activeIndex}`)
      ?.scrollIntoView?.({ block: 'nearest' });
  }, [activeIndex, isOpen, listId]);

  const choose = (app: Application) => {
    close(false);
    onSelect(app.applicationId);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (results.length === 0) return;
      const step = event.key === 'ArrowDown' ? 1 : -1;
      setActiveIndex(
        (index) => (index + step + results.length) % results.length,
      );
    } else if (event.key === 'Home' || event.key === 'End') {
      if (results.length === 0) return;
      event.preventDefault();
      setActiveIndex(event.key === 'Home' ? 0 : results.length - 1);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      const app = results[activeIndex];
      if (app) choose(app);
    }
  };

  const triggerName = current
    ? nameOf(current)
    : t('sidebar.picker.placeholder');

  return (
    <div ref={rootRef} className="flex flex-col gap-2">
      <button
        ref={buttonRef}
        type="button"
        aria-expanded={isOpen}
        aria-controls={isOpen ? panelId : undefined}
        aria-label={`${t('sidebar.picker.label')}, ${triggerName}`}
        title={current ? triggerName : undefined}
        onClick={() => (isOpen ? close(false) : open())}
        className={`focus-ring bg-surface-card flex h-10 w-full cursor-pointer items-center gap-3 rounded-button border px-3 text-left transition-colors ${
          isOpen
            ? 'border-accent'
            : 'border-border hover:border-border-strong hover:bg-surface-hover'
        }`}
      >
        {current && (
          <span
            aria-hidden="true"
            className={`h-3 w-3 shrink-0 rounded-full ${STATUS_DOT_CLASS[current.status] ?? 'bg-status-sent'}`}
          />
        )}
        <span
          className={`text-button-s min-w-0 flex-1 truncate ${current ? 'text-idle' : 'text-text-weaker'}`}
        >
          {triggerName}
        </span>
        <CaretIcon
          size={16}
          aria-hidden="true"
          className="text-icon shrink-0"
        />
      </button>

      {isOpen && (
        <div
          id={panelId}
          className="border-border bg-surface-card rounded-card flex flex-col border p-1"
        >
          <div className="border-border-input bg-background focus-within:border-accent m-1 flex h-10 items-center gap-2 rounded-button border px-3">
            <SearchIcon
              size={14}
              aria-hidden="true"
              className="text-text-weaker shrink-0"
            />
            <input
              ref={inputRef}
              type="text"
              role="combobox"
              aria-expanded="true"
              aria-controls={listId}
              aria-autocomplete="list"
              aria-activedescendant={
                results[activeIndex] ? optionId(activeIndex) : undefined
              }
              aria-label={t('sidebar.picker.search')}
              placeholder={t('sidebar.picker.search')}
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                setActiveIndex(0);
              }}
              onKeyDown={onKeyDown}
              autoComplete="off"
              className="text-body-m text-text placeholder:text-text-weakest min-w-0 flex-1 bg-transparent outline-none"
            />
          </div>

          <ul
            id={listId}
            role="listbox"
            aria-label={t('sidebar.picker.label')}
            className="flex max-h-72 flex-col gap-0.5 overflow-y-auto"
          >
            {results.map((app, index) => {
              const isCurrent = app.applicationId === currentId;
              const status = t(STATUS_LABEL_KEYS[app.status]);
              return (
                // Keyboard use goes through the combobox input above
                // (aria-activedescendant); the click is for the pointer.
                // eslint-disable-next-line jsx-a11y/click-events-have-key-events
                <li
                  key={app.applicationId}
                  id={optionId(index)}
                  role="option"
                  aria-selected={isCurrent}
                  onMouseDown={(event) => event.preventDefault()}
                  onMouseEnter={() => setActiveIndex(index)}
                  onClick={() => choose(app)}
                  className={`flex cursor-pointer items-start gap-3 rounded-button px-3 py-2 ${
                    index === activeIndex ? 'bg-surface-hover' : ''
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className={`mt-1 h-3 w-3 shrink-0 rounded-full ${STATUS_DOT_CLASS[app.status] ?? 'bg-status-sent'}`}
                  />
                  <span className="min-w-0 flex-1">
                    <span
                      className={`text-body-m block truncate ${isCurrent ? 'text-text font-semibold' : 'text-text'}`}
                    >
                      <Highlight text={nameOf(app)} query={query} />
                    </span>
                    <span className="text-body-s text-text-weaker block truncate">
                      {status}
                      {app.jobTitle && (
                        <>
                          {' · '}
                          <Highlight text={app.jobTitle} query={query} />
                        </>
                      )}
                    </span>
                  </span>
                  {isCurrent && (
                    <CheckIcon
                      size={12}
                      aria-hidden="true"
                      className="text-accent mt-1 shrink-0"
                    />
                  )}
                </li>
              );
            })}
          </ul>

          {/* One live region, present from the panel's first render, says
              what the search found; the visible texts below repeat it and
              stay out of the accessibility tree so it is not read twice. */}
          <span aria-live="polite" className="sr-only">
            {hasQuery ? (results.length > 0 ? resultsText : noResultText) : ''}
          </span>

          {results.length === 0 && (
            <p
              aria-hidden="true"
              className="text-body-m text-text-weak px-3 py-3"
            >
              {noResultText}
            </p>
          )}

          <p className="border-border text-body-s text-text-weaker mt-1 flex flex-wrap items-center gap-x-1 border-t px-3 pt-2 pb-1.5">
            {hasQuery && results.length > 0 && (
              <span aria-hidden="true">{`${resultsText} · `}</span>
            )}
            <Link
              to="/applications"
              onClick={() => close(false)}
              className="focus-ring text-text-link rounded-xs hover:underline"
            >
              {t('sidebar.picker.all')}
            </Link>
          </p>
        </div>
      )}
    </div>
  );
};

export default ApplicationPicker;
