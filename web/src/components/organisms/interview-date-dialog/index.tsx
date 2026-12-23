import { Button } from '@/components/atoms/button';
import { ApplicationIdentity } from '@/components/molecules/application-identity';
import { DateField } from '@/components/molecules/date-field';
import { useModalFocus } from '@/hooks/ui/useModalFocus';
import type { Application } from '@/services/applications/types';
import { dateInputToIso } from '@/utils/date-input';
import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';

export interface InterviewDateDialogProps {
  /** The application that has just moved to the interview step. */
  application: Application;
  onSave: (interviewAt: string) => void;
  /** The date is not known yet. Escape does the same. */
  onSkip: () => void;
  /** Where the focus goes on close. What opened the dialog (a menu item, a
   * dragged card) is gone by then: the card has changed column. */
  returnFocus: () => HTMLElement | null;
}

/**
 * Asks for the interview date once an application reaches the interview step:
 * the moment the user has it at hand. The move is already made, so there is
 * nothing to cancel, only a date to give now or later.
 */
export const InterviewDateDialog = ({
  application,
  onSave,
  onSkip,
  returnFocus,
}: InterviewDateDialogProps) => {
  const { t } = useTranslation('app');
  const titleId = useId();
  const descriptionId = useId();
  const fieldId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [day, setDay] = useState('');
  const [isRefused, setIsRefused] = useState(false);
  const canSave = day !== '' && !isRefused;

  useModalFocus(dialogRef, inputRef, onSkip);

  const returnFocusRef = useRef(returnFocus);
  returnFocusRef.current = returnFocus;
  useEffect(() => {
    // After a keyboard drag, dnd-kit gives the focus back to the card one
    // frame later, behind the dialog.
    const keepInside = (event: FocusEvent) => {
      if (!dialogRef.current?.contains(event.target as Node)) {
        inputRef.current?.focus();
      }
    };
    document.addEventListener('focusin', keepInside);
    return () => {
      document.removeEventListener('focusin', keepInside);
      returnFocusRef.current()?.focus();
    };
  }, []);

  const save = (date: string) => {
    if (date) onSave(dateInputToIso(date));
  };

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
          {t('applications.interviewDialog.title')}
        </h2>
        <div className="bg-surface-raised mt-4 flex items-center gap-2.5 rounded-lg p-2">
          <ApplicationIdentity application={application} />
        </div>
        <label
          htmlFor={fieldId}
          className="text-label-m text-text mt-4 mb-1.5 block"
        >
          {t('applications.card.interviewDate')}
        </label>
        <div
          ref={(node) => {
            inputRef.current = node?.querySelector('input') ?? null;
          }}
        >
          <DateField
            id={fieldId}
            value={day}
            onChange={setDay}
            onValidityChange={(valid) => setIsRefused(!valid)}
            // The day read from the field, not `day`: a date just erased, or
            // half erased, must not be saved.
            onEnter={save}
          />
        </div>
        <p id={descriptionId} className="text-body-m text-text-weak mt-3">
          {t('applications.interviewDialog.why')}
        </p>
        <div className="mt-6 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          <Button
            type="button"
            variant="outlined"
            color="neutral"
            onClick={onSkip}
          >
            {t('applications.interviewDialog.skip')}
          </Button>
          <Button
            type="button"
            color="accent"
            disabled={!canSave}
            onClick={() => save(day)}
          >
            {t('applications.interviewDialog.save')}
          </Button>
        </div>
      </div>
    </div>,
    document.body,
  );
};

export default InterviewDateDialog;
