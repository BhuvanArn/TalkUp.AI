import { Button } from '@/components/atoms/button';
import { Icon } from '@/components/atoms/icon';
import SimulationCaption from '@/components/molecules/simulation-caption';
import SimulationTurnIndicator from '@/components/molecules/simulation-turn-indicator';
import VideoAreaControlsBar from '@/components/molecules/video-area-controls-bar';
import RecruiterAvatarPanel from '@/components/organisms/recruiter-avatar';
import type { RecruiterFallbackReasonKey } from '@/components/organisms/recruiter-avatar/types';
import type { PanelTab } from '@/config/panel-tabs';
import type { RecruiterAvatarTuning } from '@/config/recruiter-avatar';
import type { AiSpeechTurn } from '@/hooks/simulation/useAudioPlayback';
import type { InterviewTurn } from '@/hooks/simulation/useInterviewTurn';
import type { RecruiterAvatarMode } from '@/hooks/simulation/useRecruiterAvatarCapability';
import { cn } from '@/utils/cn';
import type { Caption } from '@/utils/simulation/caption';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { useAudioAnalyzer } from '../../../hooks/streams/useAudioAnalyzer';
import { useStreamControls } from '../../../hooks/streams/useStreamControls';
import { useVideoStream } from '../../../hooks/streams/useVideoStream';

interface SimulationVideoAreaProps {
  isAiSpeaking?: boolean;
  isAwaitingAiResponse?: boolean;
  /** Who has the floor, null until the call is live. */
  turn?: InterviewTurn | null;
  /** The app listens to the candidate. */
  isFloorOpen?: boolean;
  /** Opens the lost connection again now. */
  onReconnect?: () => void;
  /** The recruiter's sentence, shown under the video while captions are on. */
  caption?: Caption | null;
  areCaptionsOn?: boolean;
  onToggleCaptions?: () => void;
  speechTurn?: AiSpeechTurn | null;
  recruiterName?: string;
  recruiterRole?: string;
  portraitUrl?: string;
  avatarUrl?: string;
  avatarTuning?: RecruiterAvatarTuning;
  avatarMode?: RecruiterAvatarMode;
  avatarFallbackReason?: string | null;
  onAvatarFallbackRequest?: (reasonKey: RecruiterFallbackReasonKey) => void;
  startWithCamera?: boolean;
  onStreamChange?: (stream: MediaStream | null) => void;
  /** The microphone could not be opened. */
  onMediaError?: () => void;
  onSpeakerChange?: (active: boolean) => void;
  onCameraChange?: (active: boolean) => void;
  openTab?: PanelTab | null;
  panelId?: string;
  onTogglePanel?: (tab: PanelTab) => void;
  onLeave?: () => void;
  /** Connection or queue state, centred on the recruiter tile. */
  overlay?: ReactNode;
}

/**
 * The stage of the interview room: the recruiter large, the self-view small,
 * and the control bar under them. Both are placed on the room's grid.
 */
const SimulationVideoArea = ({
  isAiSpeaking = false,
  isAwaitingAiResponse = false,
  turn = null,
  isFloorOpen = false,
  onReconnect,
  caption = null,
  areCaptionsOn = false,
  onToggleCaptions,
  speechTurn = null,
  recruiterName,
  recruiterRole,
  portraitUrl = '/recruiters/sophie-martin.jpg',
  avatarUrl = '/avatars/recruiter-professional.glb',
  avatarTuning,
  avatarMode = 'fallback',
  avatarFallbackReason = null,
  onAvatarFallbackRequest,
  startWithCamera = true,
  onStreamChange,
  onMediaError,
  onSpeakerChange,
  onCameraChange,
  openTab = null,
  panelId = 'simulation-panel',
  onTogglePanel = () => {},
  onLeave = () => {},
  overlay,
}: SimulationVideoAreaProps = {}): React.ReactElement => {
  const { t } = useTranslation('app');
  const [micWanted, setMicWanted] = useState(true);
  const [cameraWanted, setCameraWanted] = useState(startWithCamera);
  const [stream, setStream] = useState<MediaStream | null>(null);

  const { videoRef, isStreaming } = useVideoStream({
    shouldStartWithMic: micWanted,
    shouldStartWithCamera: cameraWanted,
    autoStart: true,
    onError: onMediaError,
  });

  const {
    isMicActive,
    isSpeakerActive,
    isCameraActive,
    setIsCameraActive,
    toggleMic,
    toggleSpeaker,
    toggleCamera,
  } = useStreamControls(videoRef, {
    initialCameraActive: startWithCamera,
    onMicChange: setMicWanted,
    onCameraChange: (active) => {
      setCameraWanted(active);
      onCameraChange?.(active);
    },
    onSpeakerChange,
  });

  const micButtonRef = useRef<HTMLButtonElement>(null);
  // The buttons of the line go with the click: the focus moves to the
  // microphone's own button, not to the top of the page.
  const unmute = () => {
    toggleMic();
    micButtonRef.current?.focus();
  };
  const reconnect = () => {
    onReconnect?.();
    micButtonRef.current?.focus();
  };

  const { isSpeaking, audioLevel } = useAudioAnalyzer(stream);

  const onStreamChangeRef = useRef(onStreamChange);
  onStreamChangeRef.current = onStreamChange;

  useEffect(() => {
    const currentStream =
      typeof MediaStream !== 'undefined' &&
      videoRef.current?.srcObject instanceof MediaStream
        ? videoRef.current.srcObject
        : null;
    // The camera may have been refused while the mic opened.
    if (currentStream && currentStream.getVideoTracks().length === 0) {
      setIsCameraActive(false);
    }
    setStream(currentStream);
    onStreamChangeRef.current?.(currentStream);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isStreaming]);

  return (
    <>
      <div className="bg-night-raised rounded-card relative col-start-1 row-start-2 mx-4 min-h-0 overflow-hidden">
        <div
          className={cn(
            'rounded-card absolute inset-0 overflow-hidden',
            isAiSpeaking && 'ring-on-media ring-2 ring-inset',
          )}
        >
          <RecruiterAvatarPanel
            active={isStreaming}
            isAiSpeaking={isAiSpeaking}
            isAwaitingAiResponse={isAwaitingAiResponse}
            speechTurn={speechTurn}
            recruiterName={recruiterName}
            recruiterRole={recruiterRole}
            portraitUrl={portraitUrl}
            avatarUrl={avatarUrl}
            avatarTuning={avatarTuning}
            avatarMode={avatarMode}
            capabilityFallbackReason={avatarFallbackReason}
            onFallbackRequest={(reason) => onAvatarFallbackRequest?.(reason)}
          />
        </div>

        {overlay ? (
          <div className="bg-scrim/60 absolute inset-0 z-30 flex items-center justify-center p-4">
            {overlay}
          </div>
        ) : (
          // On the video, not in the bar, which is full on a phone.
          <Button
            type="button"
            variant="text"
            color="neutral"
            size="md"
            squared
            aria-label={t('videoControls.captions')}
            title={t('videoControls.captions')}
            aria-pressed={areCaptionsOn}
            onClick={onToggleCaptions}
            className={cn(
              'focus-ring-night bg-night text-on-media hover:bg-night-line hover:text-on-media active:bg-night-line active:text-on-media absolute top-4 right-4 z-20 border-2',
              // As the bar's open buttons: white is kept for the turn line.
              areCaptionsOn ? 'border-on-media' : 'border-night-line',
              // The open panel lies over it there: no focus on a hidden button.
              openTab && 'max-lg:invisible',
            )}
          >
            <Icon icon="captions" size="md" aria-hidden="true" />
          </Button>
        )}

        <div
          className={cn(
            'bg-night border-night-line rounded-button absolute right-4 bottom-4 z-20 aspect-video w-52 max-w-2/5 overflow-hidden border',
            // Only while the app listens: it says that the voice is heard.
            isSpeaking &&
              isMicActive &&
              isFloorOpen &&
              'border-success border-2',
          )}
        >
          <video
            ref={videoRef}
            aria-label={t('simulations.room.selfView')}
            className={cn(
              'h-full w-full -scale-x-100 object-cover',
              !isCameraActive && 'invisible',
            )}
            muted
            playsInline
          />
          {!isCameraActive ? (
            <div className="text-night-text-weak absolute inset-0 flex items-center justify-center">
              <Icon icon="video-off" size="lg" aria-hidden="true" />
            </div>
          ) : null}
          <span className="bg-night text-on-media text-body-s rounded-button absolute bottom-2 left-2 flex items-center gap-1 px-2 py-0.5">
            {!isMicActive ? (
              <Icon icon="mic-off" size="xs" aria-hidden="true" />
            ) : null}
            {t('simulations.speakers.you')}
          </span>
        </div>
      </div>

      <div className="col-start-1 row-start-3">
        {areCaptionsOn ? <SimulationCaption caption={caption} /> : null}
        <SimulationTurnIndicator
          turn={turn}
          recruiterName={
            recruiterName?.split(' ')[0] ?? t('simulations.speakers.ai')
          }
          isMicActive={isMicActive}
          level={audioLevel}
          onUnmute={unmute}
          onReconnect={reconnect}
        />
        <VideoAreaControlsBar
          isMicActive={isMicActive}
          isCameraActive={isCameraActive}
          isSpeakerActive={isSpeakerActive}
          toggleMic={toggleMic}
          toggleSpeaker={toggleSpeaker}
          toggleCamera={toggleCamera}
          openTab={openTab}
          panelId={panelId}
          onTogglePanel={onTogglePanel}
          onLeave={onLeave}
          micButtonRef={micButtonRef}
        />
      </div>
    </>
  );
};

export default SimulationVideoArea;
