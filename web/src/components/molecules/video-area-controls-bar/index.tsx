import { Button } from '@/components/atoms/button';
import { Icon } from '@/components/atoms/icon';
import type { IconName } from '@/components/atoms/icon/icon-map';
import type { PanelTab } from '@/config/panel-tabs';
import { cn } from '@/utils/cn';
import type { Ref } from 'react';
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
  micButtonRef?: Ref<HTMLButtonElement>;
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
  ref?: Ref<HTMLButtonElement>;
}

function Control({
  icon,
  label,
  onClick,
  off,
  open,
  controls,
  ref,
}: ControlProps) {
  return (
    <Button
      ref={ref}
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
        'focus-ring-night border-2',
        off
          ? 'bg-night-danger text-night-on-danger hover:bg-night-danger hover:text-night-on-danger active:bg-night-danger active:text-night-on-danger hover:border-on-media'
          : 'bg-night-raised text-on-media hover:bg-night-line hover:text-on-media active:bg-night-line active:text-on-media',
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
  micButtonRef,
}: VideoAreaControlsBarProps): React.ReactElement {
  const { t } = useTranslation('app');

  return (
    <div className="flex flex-wrap items-center justify-center gap-2 px-4 pt-3 pb-5 sm:grid sm:grid-cols-[1fr_auto_1fr]">
      <div className="flex items-center gap-1 sm:col-start-2 sm:gap-2">
        <Control
          ref={micButtonRef}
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
        <span
          aria-hidden="true"
          className="bg-night-line mx-1 h-8 w-px sm:mx-2"
        />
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
        <Control
          icon="cv"
          label={t('simulations.room.tabs.cheatSheet')}
          open={openTab === 'cheatSheet'}
          controls={panelId}
          onClick={() => onTogglePanel('cheatSheet')}
        />
      </div>
      <Button
        type="button"
        size="lg"
        color="error"
        onClick={onLeave}
        className="focus-ring-night bg-night-danger text-night-on-danger hover:bg-night-danger hover:text-night-on-danger active:bg-night-danger border-on-media/0 hover:border-on-media border-2 sm:justify-self-end"
      >
        <Icon icon="hang-up" size="md" aria-hidden="true" />
        {t('simulations.room.leave')}
      </Button>
    </div>
  );
}

export default VideoAreaControlsBar;
