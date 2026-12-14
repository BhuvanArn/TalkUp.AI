import { Button } from '@/components/atoms/button';
import { Icon } from '@/components/atoms/icon';
import type { IconName } from '@/components/atoms/icon/icon-map';
import type { PanelTab } from '@/components/organisms/simulation-side-panel';
import { STAGE_FOCUS } from '@/components/organisms/simulation-workspace/stage';
import { cn } from '@/utils/cn';
import { useTranslation } from 'react-i18next';

interface VideoAreaControlsBarProps {
  isMicActive: boolean;
  isSpeakerActive: boolean;
  isCameraActive: boolean;
  toggleMic: () => void;
  toggleSpeaker: () => void;
  toggleCamera: () => void | Promise<void>;
  openTab: PanelTab | null;
  panelId: string;
  onTogglePanel: (tab: PanelTab) => void;
  onLeave: () => void;
  className?: string;
}

interface ControlProps {
  icon: IconName;
  label: string;
  onClick: () => void;
  /** A device that is off. */
  off?: boolean;
  /** Whether the panel tab this button shows is open. */
  open?: boolean;
  controls?: string;
}

function Control({ icon, label, onClick, off, open, controls }: ControlProps) {
  return (
    <Button
      type="button"
      variant="text"
      color="neutral"
      size="lg"
      squared
      aria-label={label}
      title={label}
      aria-expanded={open}
      aria-controls={controls}
      onClick={onClick}
      className={cn(
        STAGE_FOCUS,
        'border-2',
        off
          ? 'bg-stage-danger text-stage-on-danger hover:bg-stage-danger hover:text-stage-on-danger active:bg-stage-danger active:text-stage-on-danger hover:border-on-media'
          : 'bg-stage-raised text-on-media hover:bg-stage-line hover:text-on-media active:bg-stage-line active:text-on-media',
        open && 'border-on-media',
      )}
    >
      <Icon icon={icon} size="md" aria-hidden="true" />
    </Button>
  );
}

/**
 * Bottom bar of the interview room: devices, then the side panel, and "Leave"
 * alone on the right so it is never hit by mistake.
 */
function VideoAreaControlsBar({
  isMicActive,
  isSpeakerActive,
  isCameraActive,
  toggleMic,
  toggleSpeaker,
  toggleCamera,
  openTab,
  panelId,
  onTogglePanel,
  onLeave,
  className,
}: VideoAreaControlsBarProps): React.ReactElement {
  const { t } = useTranslation('app');

  return (
    <div
      className={cn(
        'flex flex-wrap items-center justify-center gap-2 px-4 py-5 sm:grid sm:grid-cols-[1fr_auto_1fr]',
        className,
      )}
    >
      <div className="flex items-center gap-2 sm:col-start-2">
        <Control
          icon={isMicActive ? 'mic-on' : 'mic-off'}
          off={!isMicActive}
          label={t(
            isMicActive ? 'videoControls.muteMic' : 'videoControls.unmuteMic',
          )}
          onClick={toggleMic}
        />
        <Control
          icon={isCameraActive ? 'video' : 'video-off'}
          off={!isCameraActive}
          label={t(
            isCameraActive
              ? 'videoControls.cameraOff'
              : 'videoControls.cameraOn',
          )}
          onClick={() => void toggleCamera()}
        />
        <Control
          icon={isSpeakerActive ? 'speaker' : 'speaker-off'}
          off={!isSpeakerActive}
          label={t(
            isSpeakerActive
              ? 'videoControls.muteSpeaker'
              : 'videoControls.unmuteSpeaker',
          )}
          onClick={toggleSpeaker}
        />
        <span aria-hidden="true" className="bg-stage-line mx-2 h-8 w-px" />
        <Control
          icon="conversation"
          label={t('simulations.room.tabs.transcript')}
          open={openTab === 'transcript'}
          controls={panelId}
          onClick={() => onTogglePanel('transcript')}
        />
        <Control
          icon="app-notes"
          label={t('simulations.room.tabs.notes')}
          open={openTab === 'notes'}
          controls={panelId}
          onClick={() => onTogglePanel('notes')}
        />
      </div>
      <Button
        type="button"
        size="lg"
        color="error"
        onClick={onLeave}
        className={cn(
          STAGE_FOCUS,
          'bg-stage-danger text-stage-on-danger hover:bg-stage-danger hover:text-stage-on-danger active:bg-stage-danger border-on-media/0 hover:border-on-media border-2 sm:justify-self-end',
        )}
      >
        <Icon icon="hang-up" size="md" aria-hidden="true" />
        {t('simulations.room.leave')}
      </Button>
    </div>
  );
}

export default VideoAreaControlsBar;
