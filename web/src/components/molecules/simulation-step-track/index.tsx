import {
  INTERVIEW_PHASES,
  INTERVIEW_PHASE_LABEL_KEYS,
  type InterviewPhase,
} from '@/config/interview-phases';
import { cn } from '@/utils/cn';
import { useTranslation } from 'react-i18next';

/**
 * The six steps of the interview, on the stage: done and current ones filled,
 * the current one named in semibold. Below `lg` only the current one is named.
 */
export default function SimulationStepTrack({
  phase,
}: {
  phase: InterviewPhase;
}) {
  const { t } = useTranslation('app');
  const current = INTERVIEW_PHASES.indexOf(phase);

  return (
    <ol
      aria-label={t('simulations.room.steps')}
      className="flex min-w-0 flex-1 gap-1"
    >
      {INTERVIEW_PHASES.map((id, index) => (
        <li
          key={id}
          aria-current={index === current ? 'step' : undefined}
          className={cn(
            'flex min-w-0 flex-1 flex-col gap-2',
            index === current && 'max-lg:flex-[3]',
          )}
        >
          <span
            aria-hidden="true"
            className={cn(
              'h-1 rounded-full',
              index <= current ? 'bg-on-media' : 'bg-stage-line',
            )}
          />
          <span
            className={cn(
              'text-body-s truncate',
              index === current
                ? 'text-on-media font-semibold'
                : 'text-stage-text-weak max-lg:sr-only',
            )}
          >
            {t(INTERVIEW_PHASE_LABEL_KEYS[id])}
            {index < current ? (
              <span className="sr-only"> {t('simulations.room.stepDone')}</span>
            ) : null}
          </span>
        </li>
      ))}
    </ol>
  );
}
