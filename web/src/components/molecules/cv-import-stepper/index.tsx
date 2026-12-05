import { Fragment } from 'react';
import { useTranslation } from 'react-i18next';

import {
  StepIndicator,
  type StepStatus,
} from '../../atoms/cv-import-step-indicator';

/** The three inputs of the compatibility analysis, in order. */
export const ANALYSIS_STEPS = ['offer', 'cv', 'date'] as const;
export type AnalysisStep = (typeof ANALYSIS_STEPS)[number];

interface StepperProps {
  /** The step on screen. */
  current: AnalysisStep;
  /** Steps whose input is valid; they show a check and can be reopened. */
  done: ReadonlySet<AnalysisStep>;
  /** Opens a done step again. */
  onSelect: (step: AnalysisStep) => void;
}

/**
 * Stepper Molecule
 * @description The compatibility analysis steps are the user's three inputs
 * (offer, CV, interview date). The current step is marked for assistive tech
 * with `aria-current="step"`; done steps are buttons that reopen them.
 */
export const Stepper = ({ current, done, onSelect }: StepperProps) => {
  const { t } = useTranslation('app');

  return (
    <nav
      aria-label={t('cv.steps.label')}
      className="bg-background border-border rounded-card border px-6 py-4"
    >
      <ol className="flex flex-wrap items-center gap-x-3 gap-y-2">
        {ANALYSIS_STEPS.map((step, index) => {
          const status: StepStatus =
            step === current ? 'current' : done.has(step) ? 'done' : 'todo';
          const indicator = (
            <StepIndicator
              number={index + 1}
              label={t(`cv.steps.${step}`)}
              status={status}
              doneLabel={t('cv.steps.done')}
            />
          );
          return (
            <Fragment key={step}>
              {index > 0 && (
                <li
                  aria-hidden="true"
                  className="bg-border hidden h-px min-w-6 flex-1 sm:block"
                />
              )}
              <li aria-current={status === 'current' ? 'step' : undefined}>
                {status === 'done' ? (
                  <button
                    type="button"
                    onClick={() => onSelect(step)}
                    className="focus-ring rounded-button -mx-1 cursor-pointer px-1 py-1 hover:underline"
                  >
                    {indicator}
                  </button>
                ) : (
                  <span className="block py-1">{indicator}</span>
                )}
              </li>
            </Fragment>
          );
        })}
      </ol>
    </nav>
  );
};
