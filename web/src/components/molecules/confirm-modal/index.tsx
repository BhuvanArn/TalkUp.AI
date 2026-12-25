import { Button } from '@/components/atoms/button';
import { Icon } from '@/components/atoms/icon';
import { ModalFocus } from '@/components/atoms/modal-focus';
import { useEffect, useId, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';

import { ConfirmModalProps } from './types';

/**
 * ConfirmModal component
 *
 * A centered confirmation dialog with an icon, title, message and two actions: confirm and cancel.
 *
 * Renders a backdrop and a modal panel. When closed (isOpen === false) the component returns null.
 *
 * @remarks
 * - Keyboard: the focus starts on Cancel and stays inside; Escape calls `onCancel()`; closing gives the focus back.
 * - Backdrop: Clicking the backdrop will call `onCancel()`.
 * - Scrolling: While the modal is open the document body overflow is set to "hidden"; on close (or unmount) it is restored.
 * - Effects: Event listeners and body style changes are cleaned up on unmount.
 *
 * @param props : ConfirmModalProps - Props for the confirmation modal component.
 *
 * @returns A JSX element representing the modal when open, otherwise `null`.
 *
 * @example
 * <ConfirmModal
 *   isOpen={isOpen}
 *   title="Delete item"
 *   message="Are you sure you want to delete this item? This action cannot be undone."
 *   confirmLabel="Delete"
 *   cancelLabel="Keep"
 *   confirmColor="error"
 *   icon="trash"
 *   onConfirm={() => handleDelete(id)}
 *   onCancel={() => setIsOpen(false)}
 * />
 */
export const ConfirmModal = ({
  isOpen,
  title,
  message,
  confirmLabel,
  cancelLabel,
  confirmColor = 'error',
  icon = 'warning',
  onConfirm,
  onCancel,
}: ConfirmModalProps) => {
  const { t } = useTranslation();

  const dialogRef = useRef<HTMLDivElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  const messageId = useId();

  // Prevent body scroll when modal is open
  useEffect(() => {
    if (isOpen) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = 'unset';
    }

    return () => {
      document.body.style.overflow = 'unset';
    };
  }, [isOpen]);

  if (!isOpen) return null;

  const getIconColor = () => {
    switch (icon) {
      case 'error':
      case 'trash':
        return 'text-error';
      case 'warning':
        return 'text-warning';
      case 'info':
        return 'text-accent';
      default:
        return 'text-text-idle';
    }
  };

  // At the root of the page: inside a scrolling or moved parent (the cards on
  // a phone), `fixed` would be clipped by it.
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center">
      <button
        type="button"
        className="absolute inset-0 bg-scrim/50 transition-opacity"
        onClick={onCancel}
        aria-label={t('confirmModal.close')}
      />

      <ModalFocus
        dialogRef={dialogRef}
        initialRef={cancelRef}
        onEscape={onCancel}
      />
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={messageId}
        className="relative bg-white rounded-lg shadow-xl max-w-md w-full mx-4 animate-fadeIn"
      >
        <div className="flex flex-col items-center p-6 pb-4">
          <div
            className={`w-12 h-12 rounded-full flex items-center justify-center mb-4 ${
              icon === 'error' || icon === 'trash'
                ? 'bg-error-weaker'
                : icon === 'warning'
                  ? 'bg-warning-weaker'
                  : 'bg-accent-weaker'
            }`}
          >
            <Icon icon={icon} className={`w-6 h-6 ${getIconColor()}`} />
          </div>
          <h2
            id={titleId}
            className="text-h2 text-text-idle font-semibold text-center"
          >
            {title}
          </h2>
        </div>

        <div className="px-6 pb-6">
          <p
            id={messageId}
            className="text-body-m text-text-weaker text-center mb-6"
          >
            {message}
          </p>

          <div className="flex gap-3 justify-end">
            <Button
              ref={cancelRef}
              variant="outlined"
              color="neutral"
              onClick={onCancel}
              className="flex-1"
            >
              {cancelLabel ?? t('actions.cancel')}
            </Button>
            <Button
              variant="contained"
              color={confirmColor}
              onClick={onConfirm}
              className="flex-1"
            >
              {confirmLabel ?? t('actions.confirm')}
            </Button>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
};
