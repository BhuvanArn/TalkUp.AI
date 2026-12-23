import { Button } from '@/components/atoms/button';
import { useModalFocus } from '@/hooks/ui/useModalFocus';
import { useId, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';

export interface SimulationExitDialogProps {
  recruiterName: string;
  secondsLeft: number;
  answers: number;
  /** The user was navigating elsewhere: leaving goes there, not to analysis. */
  isNavigating: boolean;
  isLeaving: boolean;
  onStay: () => void;
  onLeave: () => void;
}

/**
 * Asks before the interview is ended: what is left and what the analysis will
 * cover. Focus starts on "Keep going", Escape keeps going, Tab stays inside.
 */
export default function SimulationExitDialog({
  recruiterName,
  secondsLeft,
  answers,
  isNavigating,
  isLeaving,
  onStay,
  onLeave,
}: SimulationExitDialogProps) {
  const { t } = useTranslation('app');
  const titleId = useId();
  const descriptionId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const stayRef = useRef<HTMLButtonElement>(null);
  useModalFocus(dialogRef, stayRef, () => {
    if (!isLeaving) onStay();
  });

  return createPortal(
    <div className="bg-scrim/60 fixed inset-0 z-[100] flex items-center justify-center p-4">
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={descriptionId}
        className="bg-background border-border rounded-card w-full max-w-md border p-6 text-left shadow-xl"
      >
        <h2 id={titleId} className="text-h5 text-text">
          {t('simulations.exit.title')}
        </h2>
        <p id={descriptionId} className="text-body-m text-text-weak mt-2">
          {secondsLeft > 0
            ? t('simulations.exit.timeLeft', {
                count: Math.ceil(secondsLeft / 60),
                name: recruiterName,
              })
            : t('simulations.exit.timeUp', { name: recruiterName })}{' '}
          {answers === 0
            ? t('simulations.exit.noAnswers')
            : t('simulations.exit.answers', { count: answers })}
        </p>
        <div className="mt-6 flex flex-wrap justify-end gap-3">
          <Button
            variant="outlined"
            color="neutral"
            loading={isLeaving}
            onClick={onLeave}
          >
            {isNavigating
              ? t('simulations.exit.leave')
              : t('simulations.exit.leaveWithAnalysis')}
          </Button>
          <Button
            ref={stayRef}
            color="accent"
            disabled={isLeaving}
            onClick={onStay}
          >
            {t('simulations.exit.stay')}
          </Button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
