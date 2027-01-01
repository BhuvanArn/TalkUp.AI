import { PATH_WRITING_SECONDS, READING_SECONDS } from '@/config/analysis-wait';
import { useWaitStage } from '@/hooks/ui/useWaitStage';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

/**
 * AIProcessingOverlay Organism
 *
 * @description Covers the page while the single analysis request runs (offer
 * then CV, server-side). There is no real progress to report, so it says about
 * how long is left, never a percentage, and what comes next: the preparation
 * path is written after this, on its own page.
 */
export const AIProcessingOverlay = () => {
  const { t } = useTranslation('app');
  const dialogRef = useRef<HTMLDivElement>(null);
  const [startedAt] = useState(() => Date.now());
  const stage = useWaitStage(startedAt, READING_SECONDS);
  const isLate = stage === 'late';

  // Move focus into the dialog on mount so keyboard / screen-reader users are
  // anchored to the processing state rather than the now-inert page behind it.
  useEffect(() => {
    dialogRef.current?.focus();
  }, []);

  return (
    <div className="bg-background/90 fixed inset-0 z-50 flex h-full w-full items-center justify-center px-4">
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="ai-processing-title"
        aria-describedby="ai-processing-wait ai-processing-detail"
        tabIndex={-1}
        className="bg-surface-card border-border rounded-card flex w-full max-w-[500px] flex-col items-center gap-4 border px-4 py-8 text-center shadow-xl outline-none sm:px-8"
      >
        <div
          className="border-surface-raised border-t-accent h-12 w-12 rounded-full border-4 motion-safe:animate-spin"
          aria-hidden="true"
        />
        <h2 id="ai-processing-title" className="text-h4 text-text text-balance">
          {t('cv.processing.title')}
        </h2>
        <p id="ai-processing-wait" className="text-body-l text-text">
          {typeof stage === 'number'
            ? t('wait.about', { seconds: stage })
            : t(isLate ? 'wait.late' : 'wait.soon')}
        </p>
        {/* Announced only when it changes, once: when the wait gets long. */}
        <p
          id="ai-processing-detail"
          aria-live="polite"
          className="text-body-m text-text-weak"
        >
          {isLate
            ? t('cv.processing.late')
            : t('cv.processing.next', { seconds: PATH_WRITING_SECONDS })}
        </p>
      </div>
    </div>
  );
};
