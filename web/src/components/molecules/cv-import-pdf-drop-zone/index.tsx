import { cn } from '@/utils/cn';
import React, { useCallback, useId, useState } from 'react';
import { Trans, useTranslation } from 'react-i18next';

import { iconMap } from '../../atoms/icon/icon-map';

const UploadIcon = iconMap.upload;

/** Largest PDF the analysis accepts, matching the server limit. */
export const MAX_PDF_SIZE_MB = 5;
const MAX_PDF_SIZE_BYTES = MAX_PDF_SIZE_MB * 1024 * 1024;

interface PdfDropZoneProps {
  /** Main line, e.g. "Upload the offer as a PDF". */
  title: string;
  /** Called with a PDF under the size limit. */
  onFileSelect: (file: File) => void;
  disabled?: boolean;
}

const isPdf = (file: File) =>
  file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');

/** File-input label; `<Trans>` fills in its translated text. */
const BrowseLabel = ({
  htmlFor,
  children,
}: {
  htmlFor: string;
  children?: React.ReactNode;
}) => (
  <label
    htmlFor={htmlFor}
    className="text-text-link cursor-pointer font-semibold underline"
  >
    {children}
  </label>
);

/**
 * PdfDropZone Molecule
 * @description A compact dashed drop row for one PDF (CV or job offer):
 * drag and drop or browse, PDF only, 5 MB. The check is a client-side
 * courtesy; the server parses the file and has the last word.
 */
export const PdfDropZone = ({
  title,
  onFileSelect,
  disabled = false,
}: PdfDropZoneProps) => {
  const { t } = useTranslation('app');
  const inputId = useId();
  const errorId = `${inputId}-error`;
  const [isDragging, setIsDragging] = useState(false);
  const [error, setError] = useState<'format' | 'size' | null>(null);

  const accept = useCallback(
    (file: File) => {
      if (!isPdf(file)) return setError('format');
      if (file.size > MAX_PDF_SIZE_BYTES) return setError('size');
      setError(null);
      onFileSelect(file);
    },
    [onFileSelect],
  );

  const handleDrag = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (disabled) return;
    setIsDragging(e.type === 'dragenter' || e.type === 'dragover');
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (!disabled && file) accept(file);
  };

  return (
    <div>
      <div
        data-testid="pdf-drop-zone"
        onDragEnter={handleDrag}
        onDragOver={handleDrag}
        onDragLeave={handleDrag}
        onDrop={handleDrop}
        className={cn(
          'rounded-card focus-within:ring-accent flex items-center gap-4 border border-dashed p-4 transition-colors focus-within:ring-2',
          isDragging ? 'border-accent bg-surface' : 'border-border-input',
          // Readable when disabled (no opacity): a tinted surface says it.
          disabled && 'bg-surface-raised',
        )}
      >
        <span className="bg-surface-raised text-accent rounded-button flex h-10 w-10 shrink-0 items-center justify-center">
          <UploadIcon size={18} aria-hidden="true" />
        </span>
        <p
          className={cn(
            'text-body-m m-0',
            disabled ? 'text-text-weak' : 'text-text',
          )}
        >
          {title}
          {!disabled && (
            <>
              <Trans
                ns="app"
                i18nKey="cv.dropZone.browse"
                components={{ browse: <BrowseLabel htmlFor={inputId} /> }}
              />
            </>
          )}
          <br />
          <span className="text-body-s text-text-weaker">
            {t('cv.dropZone.formats', { max: MAX_PDF_SIZE_MB })}
          </span>
        </p>
        <input
          id={inputId}
          type="file"
          accept=".pdf,application/pdf"
          className="sr-only"
          aria-label={title}
          disabled={disabled}
          aria-describedby={error ? errorId : undefined}
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) accept(file);
            e.target.value = '';
          }}
        />
      </div>
      {error && (
        <p id={errorId} role="alert" className="text-body-s text-error mt-2">
          {error === 'format'
            ? t('cv.dropZone.errors.format')
            : t('cv.dropZone.errors.size', { max: MAX_PDF_SIZE_MB })}
        </p>
      )}
    </div>
  );
};
