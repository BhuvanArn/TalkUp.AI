import { Badge } from '@/components/atoms/badge';
import { Button } from '@/components/atoms/button';
import { Icon } from '@/components/atoms/icon';
import { StickyAction } from '@/components/atoms/sticky-action';
import {
  INTERVIEW_PHASES,
  INTERVIEW_PHASE_LABEL_KEYS,
} from '@/config/interview-phases';
import { getRecruiterAvatar } from '@/config/recruiter-avatar';
import {
  type RecruiterPersonaId,
  getRecruiterPersona,
} from '@/config/recruiter-personas';
import { useDeviceCheck } from '@/hooks/simulation';
import { cn } from '@/utils/cn';
import { type ReactNode, useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { type Hearing, MicLevel, MicPicker } from './mic-check';

function CameraPreview({ stream }: { stream: MediaStream | null }) {
  const { t } = useTranslation('app');
  const videoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !stream) return;
    video.srcObject = stream;
    void video.play()?.catch(() => {});
  }, [stream]);

  return (
    <div className="bg-night rounded-button relative hidden aspect-video w-40 shrink-0 items-center justify-center overflow-hidden sm:flex">
      {stream ? (
        <video
          ref={videoRef}
          aria-label={t('simulations.briefing.camera.preview')}
          className="h-full w-full -scale-x-100 object-cover"
          muted
          playsInline
        />
      ) : (
        <Icon
          icon="video-off"
          size="lg"
          className="text-night-text-weak"
          aria-hidden="true"
        />
      )}
    </div>
  );
}

function Step({
  index,
  error,
  children,
}: {
  index: number;
  error?: boolean;
  children: ReactNode;
}) {
  return (
    <li
      className={cn(
        'bg-surface-card rounded-card flex flex-wrap items-start gap-4 border px-5 py-4 sm:flex-nowrap',
        error ? 'border-error' : 'border-border',
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          'text-label-m flex h-7 w-7 shrink-0 items-center justify-center rounded-full',
          error
            ? 'bg-error-weak text-error-hover'
            : 'bg-surface-raised text-text-weak',
        )}
      >
        {index}
      </span>
      {children}
    </li>
  );
}

interface SimulationBriefingProps {
  personaId: RecruiterPersonaId;
  /** "Product Designer at Qonto", once the application is known. */
  jobLabel?: string;
  onStart: (options: { cameraOn: boolean }) => void;
  onChangeRecruiter: () => void;
}

/**
 * What happens before the call: check the microphone, optionally the camera,
 * and read how it goes. The interview only starts from the button.
 */
export default function SimulationBriefing({
  personaId,
  jobLabel,
  onStart,
  onChangeRecruiter,
}: SimulationBriefingProps) {
  const { t } = useTranslation('app');
  const hintId = useId();
  const persona = getRecruiterPersona(personaId);
  const avatar = getRecruiterAvatar(personaId);
  const name = persona.name.split(' ')[0];
  const {
    micState,
    micStream,
    mics,
    mic,
    micSwitchFailed,
    requestMic,
    chooseMic,
    cameraStream,
    cameraFailed,
    toggleCamera,
  } = useDeviceCheck();
  const isGranted = micState === 'granted';
  const [hearing, setHearing] = useState<Hearing>('waiting');
  const isSilent = isGranted && hearing === 'silent';
  const isBlocked = micState === 'denied' || micState === 'missing';

  const micText = () => {
    if (micState === 'denied') {
      return t('simulations.briefing.mic.denied', { name });
    }
    if (micState === 'missing') return t('simulations.briefing.mic.missing');
    if (isGranted && hearing === 'heard') {
      return t('simulations.briefing.mic.heard');
    }
    if (isSilent) {
      return mics.length > 1
        ? t('simulations.briefing.mic.silentChoose')
        : t('simulations.briefing.mic.silent');
    }
    if (isGranted) return t('simulations.briefing.mic.granted');
    return t('simulations.briefing.mic.prompt', { name });
  };

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-6 px-4 pt-6 text-left lg:grid lg:grid-cols-[minmax(0,1fr)_22.5rem] lg:grid-rows-[auto_1fr] lg:gap-x-8 lg:gap-y-4 lg:px-12 lg:pb-6">
      <div className="flex min-w-0 flex-col gap-3 lg:row-span-2">
        <div>
          <h1 className="text-h4 text-text">
            {t('simulations.briefing.title', { name: persona.name })}
          </h1>
          <p className="text-body-m text-text-weak mt-1">
            {jobLabel
              ? t('simulations.briefing.subtitle', { job: jobLabel })
              : t('simulations.briefing.duration')}
          </p>
          <p className="text-body-m text-text-weak mt-2 md:hidden">
            {t('simulations.briefing.smallScreen')}
          </p>
        </div>

        <ol className="flex flex-col gap-3">
          <Step index={1} error={isBlocked}>
            <div className="min-w-0 flex-1">
              <h2 className="text-h6 text-text flex flex-wrap items-center gap-2">
                {t('simulations.briefing.mic.title')}
                {isGranted ? (
                  <span className="bg-success-weak text-success text-label-s rounded-full px-2 py-0.5">
                    {t('simulations.briefing.mic.badgeGranted')}
                  </span>
                ) : null}
                {isBlocked ? (
                  <span className="bg-error-weak text-error-hover text-label-s rounded-full px-2 py-0.5">
                    {micState === 'denied'
                      ? t('simulations.briefing.mic.badgeDenied')
                      : t('simulations.briefing.mic.badgeMissing')}
                  </span>
                ) : null}
              </h2>
              <p
                role="status"
                className={cn(
                  'text-body-m mt-1',
                  isSilent ? 'text-warning' : 'text-text-weak',
                )}
              >
                {micText()}
              </p>
              {isGranted ? (
                <>
                  <MicLevel
                    key={micStream?.id}
                    stream={micStream}
                    onHearingChange={setHearing}
                  />
                  <MicPicker
                    mics={mics}
                    current={mic}
                    failed={micSwitchFailed}
                    onChoose={chooseMic}
                  />
                </>
              ) : null}
            </div>
            {!isGranted ? (
              <Button
                type="button"
                variant={isBlocked ? 'outlined' : 'contained'}
                color={isBlocked ? 'neutral' : 'accent'}
                size="sm"
                loading={micState === 'requesting'}
                onClick={() => void requestMic()}
                className="shrink-0 max-lg:min-h-11"
              >
                {isBlocked
                  ? t('simulations.briefing.mic.retry')
                  : t('simulations.briefing.mic.allow')}
              </Button>
            ) : null}
          </Step>

          <Step index={2}>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-h6 text-text">
                  {t('simulations.briefing.camera.title')}
                </h2>
                <Badge color="neutral">
                  {t('simulations.briefing.camera.soon')}
                </Badge>
              </div>
              <p className="text-body-m text-text-weak mt-1">
                {t('simulations.briefing.camera.text')}
              </p>
              {cameraFailed ? (
                <p role="alert" className="text-body-m text-error mt-1">
                  {t('simulations.briefing.camera.unavailable')}
                </p>
              ) : null}
              <Button
                type="button"
                variant="outlined"
                color="neutral"
                size="sm"
                className="mt-3 max-lg:min-h-11"
                onClick={() => void toggleCamera()}
              >
                <Icon
                  icon={cameraStream ? 'video-off' : 'video'}
                  size="sm"
                  aria-hidden="true"
                />
                {cameraStream
                  ? t('simulations.briefing.camera.off')
                  : t('simulations.briefing.camera.on')}
              </Button>
            </div>
            <CameraPreview stream={cameraStream} />
          </Step>

          <Step index={3}>
            <div className="min-w-0 flex-1">
              <h2 className="text-h6 text-text">
                {t('simulations.briefing.how.title')}
              </h2>
              <p className="text-body-m text-text-weak mt-1">
                {t('simulations.briefing.how.text', { name })}
              </p>
              <ol
                aria-label={t('simulations.room.steps')}
                className="mt-3 flex flex-wrap items-center gap-1"
              >
                {INTERVIEW_PHASES.map((phase, index) => (
                  <li key={phase} className="flex items-center gap-1">
                    <span className="bg-surface-raised text-text-weak text-body-s rounded-button px-2 py-1">
                      {t(INTERVIEW_PHASE_LABEL_KEYS[phase])}
                    </span>
                    {index < INTERVIEW_PHASES.length - 1 ? (
                      <Icon
                        icon="caret-right"
                        size="xs"
                        className="text-text-weaker"
                        aria-hidden="true"
                      />
                    ) : null}
                  </li>
                ))}
              </ol>
              <p className="text-body-m text-text-weak mt-3">
                {t('simulations.briefing.how.cheatSheet')}
              </p>
            </div>
          </Step>
        </ol>
      </div>

      <aside
        aria-label={t('simulations.briefing.recruiter')}
        className="bg-surface-card border-border rounded-card flex flex-col gap-3 border p-5 lg:self-start"
      >
        <img
          src={avatar.portraitUrl}
          alt=""
          className="rounded-button h-48 w-full object-cover object-[center_25%] sm:max-lg:w-80"
        />
        <div>
          <p className="text-h5 text-text">{persona.name}</p>
          <p className="text-body-m text-text-weak mt-1">
            {t(persona.roleKey)} · {t(persona.levelKey)}
          </p>
        </div>
        <p className="text-body-m text-text-weak">
          {t(persona.descriptionKey)}
        </p>
        <Button
          type="button"
          variant="outlined"
          color="neutral"
          size="md"
          className="max-lg:min-h-11"
          onClick={onChangeRecruiter}
        >
          {t('recruiter.personas.change')}
        </Button>
      </aside>

      <StickyAction>
        <Button
          type="button"
          color="accent"
          size="lg"
          className="w-full"
          disabled={!isGranted}
          aria-describedby={isGranted ? undefined : hintId}
          onClick={() => onStart({ cameraOn: cameraStream !== null })}
        >
          {t('simulations.briefing.start')}
        </Button>
        {!isGranted ? (
          <p
            id={hintId}
            className="text-body-s text-text-weaker mt-2 text-center"
          >
            {t('simulations.briefing.startHint')}
          </p>
        ) : null}
      </StickyAction>
    </div>
  );
}
