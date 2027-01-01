import { Button } from '@/components/atoms/button';
import { ModalFocus } from '@/components/atoms/modal-focus';
import { useRef } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';

interface ConfirmationModalProps {
  isOpen: boolean;
  title: string;
  message: string;
  onConfirm: () => void;
  onCancel: () => void;
  confirmText?: string;
  cancelText?: string;
}

const ConfirmationModal = ({
  isOpen,
  title,
  message,
  onConfirm,
  onCancel,
  confirmText,
  cancelText,
}: ConfirmationModalProps) => {
  const { t } = useTranslation();

  const dialogRef = useRef<HTMLDivElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);

  if (!isOpen) return null;

  return createPortal(
    <div
      className="bg-scrim/50 fixed inset-0 z-[100] flex items-center justify-center p-4"
      onClick={(event) => {
        if (event.target === event.currentTarget) onCancel();
      }}
      role="presentation"
    >
      <ModalFocus
        dialogRef={dialogRef}
        initialRef={cancelRef}
        onEscape={onCancel}
      />
      <div
        ref={dialogRef}
        className="bg-surface rounded-lg shadow-xl border border-white/10 p-6 w-full max-w-md"
        role="dialog"
        aria-modal="true"
        aria-labelledby="confirmation-modal-title"
        aria-describedby="confirmation-modal-message"
      >
        <h3
          id="confirmation-modal-title"
          className="text-body-l-strong text-active"
        >
          {title}
        </h3>
        <p
          id="confirmation-modal-message"
          className="mt-2 text-body-m text-idle"
        >
          {message}
        </p>

        <div className="mt-6 flex justify-end gap-3">
          <Button
            ref={cancelRef}
            variant="outlined"
            color="neutral"
            className="border border-border text-idle"
            onClick={onCancel}
          >
            {cancelText ?? t('actions.cancel')}
          </Button>
          <Button color="error" onClick={onConfirm}>
            {confirmText ?? t('actions.confirm')}
          </Button>
        </div>
      </div>
    </div>,
    document.body,
  );
};

export default ConfirmationModal;
