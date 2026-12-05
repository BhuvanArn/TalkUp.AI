import { FieldError } from '@/components/atoms/field-error';
import { cn } from '@/utils/cn';
import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import { Trans, useTranslation } from 'react-i18next';

import { iconMap } from '../../atoms/icon/icon-map';

const UploadIcon = iconMap.upload;

/** Largest PDF the analysis accepts, matching the server limit. */
export const MAX_PDF_SIZE_MB = 5;
const MAX_PDF_SIZE_BYTES = MAX_PDF_SIZE_MB * 1024 * 1024;

interface PdfDropZoneProps {
  /**
   * Key of the whole drop sentence, with a `<browse>` tag around the words
   * that open the file picker (one key per sentence, see I18N.md).
   */
  titleKey: 'cv.offer.pdfTitle' | 'cv.cvStep.dropTitle';
  /** Called with a PDF under the size limit. */
  onFileSelect: (file: File) => void;
  /**
   * Focus the file input on mount: the zone just replaced a removed file
   * whose Remove button had focus.
   */
  focusOnMount?: boolean;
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
  titleKey,
  onFileSelect,
  focusOnMount = false,
}: PdfDropZoneProps) => {
  const { t } = useTranslation('app');
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (focusOnMount) inputRef.current?.focus();
    // Mount only: a later change of the prop must not steal focus.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const inputId = useId();
  const titleId = `${inputId}-title`;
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
    setIsDragging(e.type === 'dragenter' || e.type === 'dragover');
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) accept(file);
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
        )}
      >
        <span className="bg-surface-raised text-accent rounded-button flex h-10 w-10 shrink-0 items-center justify-center">
          <UploadIcon size={18} aria-hidden="true" />
        </span>
        <p className="text-body-m text-text m-0">
          <span id={titleId}>
            <Trans
              ns="app"
              i18nKey={titleKey}
              components={{ browse: <BrowseLabel htmlFor={inputId} /> }}
            />
          </span>
          <br />
          <span className="text-body-s text-text-weaker">
            {t('cv.dropZone.formats', { max: MAX_PDF_SIZE_MB })}
          </span>
        </p>
        <input
          ref={inputRef}
          id={inputId}
          type="file"
          accept=".pdf,application/pdf"
          className="sr-only"
          // The whole sentence names the input: it holds the visible
          // "browse" words (WCAG 2.5.3) and says what the file is for.
          aria-labelledby={titleId}
          aria-describedby={error ? errorId : undefined}
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) accept(file);
            e.target.value = '';
          }}
        />
      </div>
      {error && (
        <FieldError
          id={errorId}
          message={
            error === 'format'
              ? t('cv.dropZone.errors.format')
              : t('cv.dropZone.errors.size', { max: MAX_PDF_SIZE_MB })
          }
        />
      )}
    </div>
  );
};
