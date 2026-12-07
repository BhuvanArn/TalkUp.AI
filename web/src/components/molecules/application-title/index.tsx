import { Button } from '@/components/atoms/button';
import { iconMap } from '@/components/atoms/icon/icon-map';
import { useDismiss } from '@/hooks/ui/useDismiss';
import { useRenameApplication } from '@/services/applications/hooks';
import type { Application } from '@/services/applications/types';
import { CUSTOM_NAME_MAX_LENGTH } from '@/utils/applicationName';
import { formatJobAtCompany } from '@/utils/jobAtCompany';
import { Link } from '@tanstack/react-router';
import { useEffect, useId, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { useTranslation } from 'react-i18next';

interface ApplicationTitleProps {
  /** Undefined while the list loads: the title shows `fallback`, no pencil. */
  application?: Application;
  /** Title when the application has neither a name nor an offer title. */
  fallback: string;
}

/**
 * Head of an application's pages (Figma Ap1): a way back to all applications,
 * the application's name, and a pencil that renames it in a popover. Once
 * renamed, the offer's own title stays in sight under the name.
 */
export const ApplicationTitle = ({
  application,
  fallback,
}: ApplicationTitleProps) => {
  const { t } = useTranslation('app');
  const [isOpen, setIsOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const BackIcon = iconMap['arrow-left'];
  const PencilIcon = iconMap.pencil;

  const offerTitle = application
    ? formatJobAtCompany(application.jobTitle, application.companyName)
    : '';
  const customName = application?.customName?.trim() || null;
  const title = customName || offerTitle || fallback;

  useDismiss(rootRef, isOpen, (cause) => {
    setIsOpen(false);
    if (cause === 'escape') buttonRef.current?.focus();
  });

  return (
    <div className="flex w-full min-w-0 flex-col gap-2">
      <Link
        to="/applications"
        className="text-button-m text-text-link focus-ring inline-flex min-h-6 items-center gap-2 self-start rounded-xs hover:underline"
      >
        <BackIcon size={16} aria-hidden="true" />
        {t('applications.detail.back')}
      </Link>
      <div ref={rootRef} className="relative flex min-w-0 items-center gap-2">
        <h1 className="text-h1 text-text-idle min-w-0 [overflow-wrap:anywhere]">
          {title}
        </h1>
        {application && (
          <button
            ref={buttonRef}
            type="button"
            aria-label={t('applications.detail.rename')}
            title={t('applications.detail.rename')}
            aria-expanded={isOpen}
            aria-haspopup="dialog"
            onClick={() => setIsOpen((open) => !open)}
            className={`focus-ring text-icon hover:bg-surface-hover hover:text-icon-hover inline-flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-button transition-colors ${
              isOpen ? 'bg-surface-hover text-icon-hover' : ''
            }`}
          >
            <PencilIcon size={20} aria-hidden="true" />
          </button>
        )}
        {isOpen && application && (
          <RenamePopover
            application={application}
            offerTitle={offerTitle}
            onClose={() => {
              setIsOpen(false);
              buttonRef.current?.focus();
            }}
          />
        )}
      </div>
      {customName && offerTitle && (
        <p className="text-body-m text-text-weaker">
          {t('applications.detail.offer', { title: offerTitle })}
        </p>
      )}
    </div>
  );
};

function RenamePopover({
  application,
  offerTitle,
  onClose,
}: {
  application: Application;
  offerTitle: string;
  onClose: () => void;
}) {
  const { t } = useTranslation(['app', 'common']);
  const rename = useRenameApplication();
  const [value, setValue] = useState(application.customName ?? '');
  const inputRef = useRef<HTMLInputElement>(null);
  const inputId = useId();
  const hintId = useId();
  const length = value.trim().length;
  const isTooLong = length > CUSTOM_NAME_MAX_LENGTH;

  useEffect(() => {
    inputRef.current?.focus();
    inputRef.current?.select();
  }, []);

  const save = (customName: string | null) => {
    if ((customName?.trim() || null) === (application.customName || null)) {
      onClose();
      return;
    }
    rename.mutate(
      { applicationId: application.applicationId, customName },
      { onSuccess: onClose },
    );
  };

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (!isTooLong) save(value);
  };

  return (
    <form
      role="dialog"
      aria-label={t('applications.detail.rename')}
      onSubmit={onSubmit}
      className="border-border bg-surface-card rounded-card absolute top-[calc(100%+8px)] left-0 z-30 flex w-full max-w-[25rem] flex-col gap-2 border p-4 shadow-lg"
    >
      <label htmlFor={inputId} className="text-body-m text-text font-semibold">
        {t('applications.detail.renameForm.label')}
      </label>
      <input
        ref={inputRef}
        id={inputId}
        type="text"
        value={value}
        onChange={(event) => setValue(event.target.value)}
        placeholder={offerTitle || undefined}
        aria-invalid={isTooLong}
        aria-describedby={hintId}
        autoComplete="off"
        className={`text-body-m text-text bg-background placeholder:text-text-weakest h-10 rounded-button border px-3 outline-none focus:ring-2 ${
          isTooLong
            ? 'border-error focus:ring-error'
            : 'border-border-input focus:ring-accent focus:border-transparent'
        }`}
      />
      <p
        id={hintId}
        className={`text-body-s ${isTooLong ? 'text-error' : 'text-text-weaker'}`}
      >
        {isTooLong
          ? t('applications.detail.renameForm.tooLong', {
              max: CUSTOM_NAME_MAX_LENGTH,
              length,
            })
          : offerTitle
            ? t('applications.detail.renameForm.original', {
                title: offerTitle,
              })
            : null}
      </p>
      {rename.isError && (
        <p role="alert" className="text-body-s text-error">
          {t('applications.detail.renameForm.error')}
        </p>
      )}
      <div className="mt-2 flex flex-wrap items-center justify-end gap-2">
        {application.customName && (
          <Button
            type="button"
            variant="text"
            color="accent"
            onClick={() => save(null)}
            disabled={rename.isPending}
            className="text-text-link mr-auto px-2"
          >
            {t('applications.detail.renameForm.reset')}
          </Button>
        )}
        <Button
          type="button"
          variant="outlined"
          color="neutral"
          onClick={onClose}
          className="border-border text-text-weak border px-5"
        >
          {t('common:actions.cancel')}
        </Button>
        <Button
          type="submit"
          color="accent"
          disabled={isTooLong || rename.isPending}
          className="px-5"
        >
          {t('common:actions.save')}
        </Button>
      </div>
    </form>
  );
}

export default ApplicationTitle;
