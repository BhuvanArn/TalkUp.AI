import { useModalFocus } from '@/hooks/ui/useModalFocus';
import type { RefObject } from 'react';

interface ModalFocusProps {
  dialogRef: RefObject<HTMLElement | null>;
  /** Takes the focus when the dialog opens. */
  initialRef: RefObject<HTMLElement | null>;
  onEscape: () => void;
}

/**
 * `useModalFocus` for a dialog that stays mounted while it is closed: render
 * this inside the dialog, so the hook lives as long as the dialog is shown.
 */
export const ModalFocus = ({
  dialogRef,
  initialRef,
  onEscape,
}: ModalFocusProps) => {
  useModalFocus(dialogRef, initialRef, onEscape);
  return null;
};
