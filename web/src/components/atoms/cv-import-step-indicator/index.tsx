import { cn } from '@/utils/cn';

import { iconMap } from '../icon/icon-map';

const CheckIcon = iconMap.check;

/** Where a step stands in the analysis flow. */
export type StepStatus = 'done' | 'current' | 'todo';

interface StepIndicatorProps {
  /** The step number, 1-based. */
  number: number;
  /** The step label, e.g. "Job offer". */
  label: string;
  status: StepStatus;
  /** Screen-reader suffix for a done step, e.g. "completed". */
  doneLabel?: string;
}

/**
 * StepIndicator Atom
 * @description One step of the analysis stepper: a numbered circle and its
 * label. Done steps show a check on the success colour, the current step is
 * accent, the others stay neutral.
 */
export const StepIndicator = ({
  number,
  label,
  status,
  doneLabel,
}: StepIndicatorProps) => (
  <span
    className={cn(
      'text-body-m flex items-center gap-2 whitespace-nowrap',
      status === 'current' && 'text-accent-hover font-semibold',
      status === 'done' && 'text-text',
      status === 'todo' && 'text-text-weaker',
    )}
  >
    <span
      aria-hidden="true"
      className={cn(
        'text-body-s-strong flex h-6 w-6 shrink-0 items-center justify-center rounded-full border',
        status === 'current' && 'bg-accent border-accent text-on-accent',
        status === 'done' && 'bg-success border-success text-on-accent',
        status === 'todo' && 'border-border-strong',
      )}
    >
      {status === 'done' ? <CheckIcon size={12} /> : number}
    </span>
    <span>
      {label}
      {status === 'done' && doneLabel && (
        <span className="sr-only">{` (${doneLabel})`}</span>
      )}
    </span>
  </span>
);
