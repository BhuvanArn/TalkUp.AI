import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';

import { AnalysisStatus } from '../../molecules/cv-import-analysis-status';

/**
 * AIProcessingOverlay Organism
 *
 * @description Covers the page while the single analysis request runs (offer
 * then CV, server-side). There is no real progress to report, so it shows a
 * spinner and one message instead of a made-up percentage.
 */
export const AIProcessingOverlay = () => {
  const { t } = useTranslation('app');
  const dialogRef = useRef<HTMLDivElement>(null);

  // Move focus into the dialog on mount so keyboard / screen-reader users are
  // anchored to the processing state rather than the now-inert page behind it.
  useEffect(() => {
    dialogRef.current?.focus();
  }, []);

  return (
    <div className="fixed inset-0 z-50 flex h-full w-full items-center justify-center bg-background/90">
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="ai-processing-title"
        tabIndex={-1}
        className="bg-background w-full max-w-[500px] rounded-3xl p-10 text-center shadow-xl outline-none"
      >
        <h2 id="ai-processing-title" className="text-h5 text-text mb-6">
          {t('cv.processing.title')}
        </h2>

        <div aria-live="polite">
          <AnalysisStatus message={t('cv.processing.message')} />
        </div>
      </div>
    </div>
  );
};
