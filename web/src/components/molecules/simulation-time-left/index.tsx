import { Icon } from '@/components/atoms/icon';
import { INTERVIEW_WARNING_SECONDS } from '@/config/interview-phases';
import { cn } from '@/utils/cn';
import { formatMinutesSeconds } from '@/utils/time';
import { useTranslation } from 'react-i18next';

interface SimulationTimeLeftProps {
  /** Seconds left, 0 once the time is over. */
  secondsLeft: number;
  /** First name of the recruiter, who wraps up when the time is over. */
  recruiterName: string;
}

/**
 * Time left in the interview. A warning badge for the last two minutes, then
 * a line saying the recruiter is wrapping up: nothing is cut.
 */
export default function SimulationTimeLeft({
  secondsLeft,
  recruiterName,
}: SimulationTimeLeftProps) {
  const { t } = useTranslation('app');
  const isOver = secondsLeft <= 0;
  const isWarning = secondsLeft <= INTERVIEW_WARNING_SECONDS;
  const time = formatMinutesSeconds(secondsLeft);
  const overLabel = t('simulations.room.timeUp', { name: recruiterName });

  return (
    <div className="flex shrink-0 items-center">
      <p
        role="timer"
        className={cn(
          'text-button-l flex h-8 items-center gap-2 whitespace-nowrap tabular-nums',
          isWarning && 'bg-warning-weak text-warning rounded-button px-3',
        )}
      >
        <Icon icon="clock" size="sm" aria-hidden="true" />
        {isOver ? overLabel : t('simulations.room.timeLeft', { time })}
      </p>
      {/* Announced once at each threshold, not every second. */}
      <span className="sr-only" aria-live="polite">
        {isOver
          ? overLabel
          : isWarning
            ? t('simulations.room.timeWarning')
            : ''}
      </span>
    </div>
  );
}
