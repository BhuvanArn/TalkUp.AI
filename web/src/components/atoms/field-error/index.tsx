import { iconMap } from '../icon/icon-map';

const AlertIcon = iconMap.warning;

interface FieldErrorProps {
  message: string;
  id?: string;
}

/**
 * FieldError Atom
 * @description One error line under a field, announced when it appears.
 * Auth forms built with TanStack Form use `FieldErrors` instead.
 */
export const FieldError = ({ message, id }: FieldErrorProps) => (
  <p
    id={id}
    role="alert"
    className="text-body-s text-error mt-2 flex items-start gap-2"
  >
    <AlertIcon size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
    {message}
  </p>
);
