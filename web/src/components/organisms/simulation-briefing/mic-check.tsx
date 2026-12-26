import { SelectorInput } from '@/components/atoms/selector-input';
import type { Microphone } from '@/hooks/simulation';
import { useAudioAnalyzer } from '@/hooks/streams/useAudioAnalyzer';
import { cn } from '@/utils/cn';
import { useEffect, useId, useState } from 'react';
import { useTranslation } from 'react-i18next';

const LEVEL_BARS = 16;
/** Sound this long is a voice, not a key being hit. */
const HEARD_AFTER_MS = 200;
/** Time to start talking before the silence is worth a word. */
const SILENT_AFTER_MS = 6000;

/** What the microphone caught so far. Once heard, a pause is only a pause. */
export type Hearing = 'waiting' | 'heard' | 'silent';

/**
 * Live microphone level, so a silent mic is noticed before the call. Mounted
 * once per stream: another microphone is listened to from scratch.
 */
export function MicLevel({
  stream,
  onHearingChange,
}: {
  stream: MediaStream | null;
  onHearingChange: (hearing: Hearing) => void;
}) {
  const { t } = useTranslation('app');
  const { audioLevel, isSpeaking } = useAudioAnalyzer(stream);
  // Speech averages well under half of the analyser's range.
  const lit = Math.min(LEVEL_BARS, Math.ceil(audioLevel / 2.5));
  const [hearing, setHearing] = useState<Hearing>('waiting');

  useEffect(() => {
    if (!isSpeaking) return;
    const timer = setTimeout(() => setHearing('heard'), HEARD_AFTER_MS);
    return () => clearTimeout(timer);
  }, [isSpeaking]);

  useEffect(() => {
    const timer = setTimeout(
      () => setHearing((now) => (now === 'heard' ? now : 'silent')),
      SILENT_AFTER_MS,
    );
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => onHearingChange(hearing), [hearing, onHearingChange]);
  // The next microphone has not been heard yet.
  useEffect(() => () => onHearingChange('waiting'), [onHearingChange]);

  return (
    <div
      role="meter"
      aria-label={t('simulations.briefing.mic.level')}
      aria-valuemin={0}
      aria-valuemax={LEVEL_BARS}
      aria-valuenow={lit}
      className="mt-3 flex h-4 items-center gap-1"
    >
      {Array.from({ length: LEVEL_BARS }, (_, index) => (
        <span
          key={index}
          className={cn(
            'h-full w-1.5 rounded-full',
            index < lit ? 'bg-success' : 'bg-surface-raised',
          )}
        />
      ))}
    </div>
  );
}

/** The microphone in use, and the others when there are any. */
export function MicPicker({
  mics,
  current,
  failed,
  onChoose,
}: {
  mics: Microphone[];
  current: Microphone | null;
  failed: boolean;
  onChoose: (deviceId: string) => Promise<void>;
}) {
  const { t } = useTranslation('app');
  const id = useId();
  // Shown at once: opening a microphone can take a second.
  const [pendingId, setPendingId] = useState<string | null>(null);

  const inUse =
    mics.find((mic) => mic.id === current?.id) ??
    mics.find((mic) => mic.label === current?.label);

  if (mics.length < 2) {
    const label = mics[0]?.label || current?.label;
    return label ? (
      <p className="text-body-m text-text mt-3 break-words">
        {t('simulations.briefing.mic.inUse', { name: label })}
      </p>
    ) : null;
  }

  return (
    <div className="mt-3">
      <label htmlFor={id} className="text-label-m text-text block">
        {t('simulations.briefing.mic.choose')}
      </label>
      <SelectorInput
        id={id}
        name="microphone"
        value={pendingId ?? inUse?.id ?? mics[0].id}
        options={mics.map((mic, index) => ({
          value: mic.id,
          label:
            mic.label ||
            t('simulations.briefing.mic.unnamed', { number: index + 1 }),
        }))}
        onChange={(event) => {
          const deviceId = event.target.value;
          setPendingId(deviceId);
          void onChoose(deviceId).finally(() =>
            setPendingId((now) => (now === deviceId ? null : now)),
          );
        }}
        className="bg-background text-text mt-1 h-11 w-full max-w-md truncate lg:h-10"
      />
      {failed ? (
        <p role="alert" className="text-body-m text-error mt-1">
          {t('simulations.briefing.mic.switchFailed')}
        </p>
      ) : null}
    </div>
  );
}
