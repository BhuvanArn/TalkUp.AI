import { Button } from '@/components/atoms/button';
import { Icon } from '@/components/atoms/icon';
import type { IconName } from '@/components/atoms/icon/icon-map';
import { ThinkingDots } from '@/components/atoms/thinking-dots';
import type { InterviewTurn } from '@/hooks/simulation/useInterviewTurn';
import { cn } from '@/utils/cn';
import { useTranslation } from 'react-i18next';

const BAR_WEIGHTS = [0.4, 0.75, 1, 0.55, 0.85];
/** Speech averages well under half of the analyser's range (0 to 100). */
const LOUD_LEVEL = 20;
/** Uneven at rest too, not to pass for the dots of a wait. */
const BAR_REST_PX = 12;
const BAR_MAX_PX = 24;

/** Bars that follow the candidate's own voice: the app hears them. */
function VoiceBars({ level }: { level: number }) {
  const loudness = Math.min(1, level / LOUD_LEVEL);
  return (
    <span aria-hidden="true" className="flex h-6 shrink-0 items-center gap-0.5">
      {BAR_WEIGHTS.map((weight) => (
        <span
          key={weight}
          className="w-1 rounded-full bg-current"
          style={{
            height:
              weight * (BAR_REST_PX + (BAR_MAX_PX - BAR_REST_PX) * loudness),
          }}
        />
      ))}
    </span>
  );
}

/** The other turns are waits: they get the thinking dots. */
const TURN_ICONS: Partial<Record<InterviewTurn, IconName>> = {
  recruiter: 'speaker',
  farewell: 'speaker',
  stuck: 'warning',
  arrivingStuck: 'warning',
  disconnected: 'warning',
  unreachable: 'warning',
};

/** With the microphone off, the turns that would invite to speak say so. */
type MutedKey = 'muted' | 'lateMuted' | 'stuckMuted';
const MUTED_KEYS: Partial<Record<InterviewTurn, MutedKey>> = {
  candidate: 'muted',
  repeat: 'muted',
  late: 'lateMuted',
  stuck: 'stuckMuted',
};

interface SimulationTurnIndicatorProps {
  /** Null until the call is live: the line keeps its place, empty. */
  turn: InterviewTurn | null;
  /** First name of the recruiter. */
  recruiterName: string;
  isMicActive: boolean;
  /** Loudness of the candidate's microphone, 0 to 100. */
  level: number;
  onUnmute: () => void;
  /** Opens the lost connection again now. */
  onReconnect: () => void;
}

/**
 * One line between the recruiter and the microphone button that says whose
 * turn it is (pistes simulation-tour-de-parole, B). It turns white, the only
 * light block of the room, when the candidate can speak. It never touches the
 * microphone button, which keeps showing the candidate's own choice.
 */
export default function SimulationTurnIndicator({
  turn,
  recruiterName,
  isMicActive,
  level,
  onUnmute,
  onReconnect,
}: SimulationTurnIndicatorProps) {
  const { t } = useTranslation('app');
  const isCandidateTurn = turn === 'candidate' || turn === 'repeat';
  // The candidate has to speak, and the microphone is off.
  const isMuted = (isCandidateTurn || turn === 'stuck') && !isMicActive;
  const isListening = isCandidateTurn && isMicActive;

  const textKey = (turn && !isMicActive && MUTED_KEYS[turn]) || turn;
  const icon = isMuted ? 'mic-off' : turn && TURN_ICONS[turn];

  return (
    // Room for two lines on a phone: the video must not resize at every turn.
    <div className="flex min-h-19 items-center sm:min-h-13 justify-center px-4 pt-3">
      <div
        className={cn(
          'text-body-m rounded-button flex min-h-10 max-w-full items-center gap-2 px-4 py-2',
          isMuted && 'bg-night-danger text-night-on-danger',
          isListening && 'bg-on-media text-night font-semibold',
          turn && !isMuted && !isListening && 'bg-night-raised text-on-media',
        )}
      >
        {isListening ? (
          <VoiceBars level={level} />
        ) : icon ? (
          <Icon icon={icon} size="sm" aria-hidden="true" className="shrink-0" />
        ) : turn ? (
          <ThinkingDots className="shrink-0" />
        ) : null}
        {/* Announced once per change; the level of the voice is not. In the
            page from the start, empty, for the first turn to be announced. */}
        <p role="status" className="min-w-0">
          {textKey
            ? t(`simulations.room.turn.${textKey}`, { name: recruiterName })
            : ''}
        </p>
        {isMuted ? (
          <Button
            type="button"
            size="sm"
            variant="outlined"
            color="neutral"
            onClick={onUnmute}
            className="focus-ring-night border-night-on-danger text-night-on-danger hover:bg-night-on-danger hover:text-night-danger -my-1 shrink-0 border max-sm:h-10 bg-transparent"
          >
            {t('simulations.room.turn.unmute')}
          </Button>
        ) : turn === 'disconnected' || turn === 'unreachable' ? (
          <Button
            type="button"
            size="sm"
            variant="outlined"
            color="neutral"
            onClick={onReconnect}
            className="focus-ring-night border-on-media text-on-media hover:bg-on-media hover:text-night -my-1 shrink-0 border max-sm:h-10 bg-transparent"
          >
            {t('simulations.room.turn.reconnect')}
          </Button>
        ) : null}
      </div>
    </div>
  );
}
