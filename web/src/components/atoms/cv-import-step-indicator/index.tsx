import { cn } from '@/utils/cn';

import { iconMap } from '../icon/icon-map';

const CheckIcon = iconMap.check;
const AlertIcon = iconMap.warning;

/**
 * Where a step stands in the analysis flow. `attention` is a step whose input
 * the server could not read: the user has to fix it, so it is not done.
 */
export type StepStatus = 'done' | 'current' | 'attention' | 'todo';

interface StepIndicatorProps {
  /** The step number, 1-based. */
  number: number;
  /** The step label, e.g. "Job offer". */
  label: string;
  status: StepStatus;
  /** Screen-reader suffix for a done step, e.g. "completed". */
  doneLabel?: string;
  /** Screen-reader suffix for a step to fix, e.g. "needs attention". */
  attentionLabel?: string;
}

/**
 * StepIndicator Atom
 * @description One step of the analysis stepper: a numbered circle and its
 * label. Done steps show a check on the success colour, the current step is
 * accent, a step to fix shows the error icon, the others stay neutral.
 */
export const StepIndicator = ({
  number,
  label,
  status,
  doneLabel,
  attentionLabel,
}: StepIndicatorProps) => {
  const suffix =
    status === 'done'
      ? doneLabel
      : status === 'attention'
        ? attentionLabel
        : undefined;
  return (
    <span
      className={cn(
        'text-body-m flex items-center gap-2 whitespace-nowrap',
        status === 'current' && 'text-accent-hover font-semibold',
        (status === 'done' || status === 'attention') && 'text-text',
        status === 'todo' && 'text-text-weaker',
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          'text-body-s-strong flex h-6 w-6 shrink-0 items-center justify-center rounded-full border',
          status === 'current' && 'bg-accent border-accent text-on-accent',
          status === 'done' && 'bg-success border-success text-on-accent',
          status === 'attention' && 'bg-error-weaker border-error text-error',
          status === 'todo' && 'border-border-strong',
        )}
      >
        {status === 'done' ? (
          <CheckIcon size={12} />
        ) : status === 'attention' ? (
          <AlertIcon size={14} />
        ) : (
          number
        )}
      </span>
      <span>
        {label}
        {suffix && <span className="sr-only">{` (${suffix})`}</span>}
      </span>
    </span>
  );
};
