import {
  RECRUITER_AVATAR_SHOW_OPTIONS,
  RECRUITER_DISPLAY_NAME,
  RECRUITER_DISPLAY_ROLE_KEY,
} from '@/config/recruiter-avatar';
import { useLocale } from '@/hooks/i18n/useLocale';
import type { AiSpeechTurn } from '@/hooks/simulation/useAudioPlayback';
import { buildWordTimings, decodeAudioChunks } from '@/utils/aiSpeechPayload';
import { formatPercent } from '@/utils/formatPercent';
import { TalkingHead } from '@met4citizen/talkinghead';
import type { ParseKeys } from 'i18next';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import {
  AVATAR_LOAD_TIMEOUT_MS,
  fetchAvatarBlob,
  toFallbackReasonKey,
  waitForElementSize,
  withTimeout,
} from './avatar-loader';
import RecruiterAvatarBackdrop from './recruiter-avatar-backdrop';
import type { RecruiterAvatar3DProps } from './types';

type InitState = 'idle' | 'loading' | 'ready' | 'error';

function applyCanvasStyles(container: HTMLElement) {
  const canvas = container.querySelector('canvas');
  if (!canvas) return;
  canvas.style.width = '100%';
  canvas.style.height = '100%';
  canvas.style.display = 'block';
  canvas.style.pointerEvents = 'none';
}

function ensureRendererRunning(head: TalkingHead, container: HTMLElement) {
  head.renderer.setClearColor(0x000000, 0);
  applyCanvasStyles(container);
  head.onResize();
  head.setView('upper');

  if (!head.isRunning) {
    head.start();
  }

  head.render();
}

/**
 * Real-time 3D recruiter avatar powered by TalkingHead (Three.js / WebGL).
 * Audio is played by useAudioPlayback — this component drives lip-sync only.
 */
export function RecruiterAvatar3D({
  active,
  avatarUrl,
  avatarTuning = RECRUITER_AVATAR_SHOW_OPTIONS,
  recruiterName = RECRUITER_DISPLAY_NAME,
  recruiterRole,
  isAwaitingAiResponse,
  speechTurn,
  onLoadError,
  onContextLost,
}: RecruiterAvatar3DProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const headRef = useRef<TalkingHead | null>(null);
  const loadGenerationRef = useRef(0);
  const objectUrlRef = useRef<string | null>(null);
  const lastSpeechTurnIdRef = useRef<number | null>(null);
  /** Sentences of a reply decode one after the other, in order. */
  const speechQueueRef = useRef<Promise<void>>(Promise.resolve());
  const [initState, setInitState] = useState<InitState>('idle');
  const [loadProgress, setLoadProgress] = useState(0);
  const { t } = useTranslation('app');
  const { intlLocale } = useLocale();
  const [loadDetail, setLoadDetail] = useState<ParseKeys<'app'> | null>(
    'recruiter.loadSteps.initializing',
  );

  const callbacksRef = useRef({ onLoadError, onContextLost });

  useEffect(() => {
    callbacksRef.current = { onLoadError, onContextLost };
  }, [onLoadError, onContextLost]);

  const revokeObjectUrl = useCallback(() => {
    if (objectUrlRef.current) {
      URL.revokeObjectURL(objectUrlRef.current);
      objectUrlRef.current = null;
    }
  }, []);

  const disposeHead = useCallback(() => {
    const head = headRef.current;
    if (head) {
      try {
        head.stopSpeaking();
        head.stop();
        head.dispose();
      } catch {
        // Best-effort cleanup during unmount or context loss.
      }
      headRef.current = null;
    }
    revokeObjectUrl();
  }, [revokeObjectUrl]);

  useEffect(() => {
    if (!active) {
      disposeHead();
      setInitState('idle');
      return;
    }

    const container = containerRef.current;
    if (!container) return;

    const generation = ++loadGenerationRef.current;
    let contextLostHandler: ((event: Event) => void) | null = null;
    let resizeObserver: ResizeObserver | null = null;

    setInitState('loading');
    setLoadProgress(0);
    setLoadDetail('recruiter.loadSteps.starting');
    disposeHead();

    const init = async () => {
      try {
        setLoadDetail('recruiter.loadSteps.viewport');
        await waitForElementSize(container);

        if (generation !== loadGenerationRef.current) return;

        const head = new TalkingHead(container, {
          lipsyncLang: 'fr',
          lipsyncModules: ['fr'],
          cameraView: 'upper',
          cameraRotateEnable: false,
          cameraPanEnable: false,
          cameraZoomEnable: false,
          modelFPS: 30,
          modelPixelRatio: 1,
          lightAmbientIntensity: 3,
          lightDirectIntensity: 28,
          avatarMood: 'neutral',
        });

        headRef.current = head;
        head.audioSpeechGainNode.gain.value = 0;
        applyCanvasStyles(container);
        head.onResize();

        setLoadDetail('recruiter.loadSteps.downloading');
        const blob = await withTimeout(
          fetchAvatarBlob(avatarUrl, (pct) => {
            if (generation !== loadGenerationRef.current) return;
            setLoadProgress(pct);
          }),
          AVATAR_LOAD_TIMEOUT_MS,
          'recruiter.fallback.downloadTimeout',
        );

        if (generation !== loadGenerationRef.current) return;

        const objectUrl = URL.createObjectURL(blob);
        objectUrlRef.current = objectUrl;

        setLoadDetail('recruiter.loadSteps.preparing');
        await withTimeout(
          head.showAvatar({
            url: objectUrl,
            lipsyncLang: 'fr',
            avatarMute: true,
            avatarMood: 'neutral',
            avatarIdleEyeContact: 0.35,
            avatarIdleHeadMove: 0.4,
            avatarSpeakingEyeContact: 0.65,
            avatarSpeakingHeadMove: 0.35,
            ...avatarTuning,
          }),
          AVATAR_LOAD_TIMEOUT_MS,
          'recruiter.fallback.parseTimeout',
        );

        if (generation !== loadGenerationRef.current) return;

        ensureRendererRunning(head, container);

        const canvas = container.querySelector('canvas');
        contextLostHandler = (event: Event) => {
          event.preventDefault();
          callbacksRef.current.onContextLost();
        };
        canvas?.addEventListener('webglcontextlost', contextLostHandler);

        resizeObserver = new ResizeObserver(() => {
          if (generation !== loadGenerationRef.current) return;
          head.onResize();
          head.render();
        });
        resizeObserver.observe(container);

        setLoadProgress(100);
        setLoadDetail(null);
        setInitState('ready');
      } catch (error) {
        if (generation !== loadGenerationRef.current) return;
        setInitState('error');
        console.warn('3D avatar failed to load:', error);
        callbacksRef.current.onLoadError(toFallbackReasonKey(error));
        disposeHead();
      }
    };

    void init();

    return () => {
      if (generation === loadGenerationRef.current) {
        loadGenerationRef.current += 1;
      }
      resizeObserver?.disconnect();
      const canvas = container.querySelector('canvas');
      if (contextLostHandler) {
        canvas?.removeEventListener('webglcontextlost', contextLostHandler);
      }
      disposeHead();
    };
  }, [active, avatarUrl, avatarTuning, disposeHead]);

  const playSpeechTurn = useCallback(
    async (turn: AiSpeechTurn) => {
      const head = headRef.current;
      if (!head || initState !== 'ready') return;

      try {
        if (head.audioCtx.state === 'suspended') {
          await head.audioCtx.resume();
        }

        // A next sentence of the same reply queues after the one speaking.
        if (!turn.continues) head.stopSpeaking();

        const audioBuffer = await decodeAudioChunks(
          head.audioCtx,
          turn.audioChunks,
        );
        if (!audioBuffer) return;

        const durationMs = audioBuffer.duration * 1000;
        const { words, wtimes, wdurations } = buildWordTimings(
          turn.response,
          durationMs,
        );

        // The sentence before it left a 300 ms break in TalkingHead's queue:
        // drop it, the voice goes on without a pause.
        const pending = head.speechQueue;
        if (turn.continues && pending.at(-1)?.break !== undefined) {
          pending.pop();
        }

        head.speakAudio(
          {
            audio: audioBuffer,
            words,
            wtimes,
            wdurations,
          },
          // A next sentence follows on: no pause, no gesture before it.
          { lipsyncLang: 'fr', isRaw: turn.continues === true },
        );
      } catch {
        // Visual-only failure — audio still plays via useAudioPlayback.
      }
    },
    [initState],
  );

  // Start lipsync once per new speech turn. Audio always plays via
  // useAudioPlayback (direct Web Audio); the avatar is visual-only, so lipsync
  // is driven by the turn arriving, independent of `isAiSpeaking` (which flips
  // asynchronously in direct mode and would otherwise race the turn).
  useEffect(() => {
    if (initState !== 'ready' || !speechTurn) return;
    if (lastSpeechTurnIdRef.current === speechTurn.id) return;

    lastSpeechTurnIdRef.current = speechTurn.id;
    const turn = speechTurn;
    speechQueueRef.current = speechQueueRef.current.then(() =>
      playSpeechTurn(turn),
    );
  }, [speechTurn, playSpeechTurn, initState]);

  useEffect(() => {
    const head = headRef.current;
    if (!head || initState !== 'ready') return;

    if (isAwaitingAiResponse && !head.isSpeaking && !head.isAudioPlaying) {
      head.setMood('neutral');
    }
  }, [isAwaitingAiResponse, initState]);

  return (
    <div className="relative h-full min-h-[240px] w-full overflow-hidden">
      <RecruiterAvatarBackdrop />

      <div
        ref={containerRef}
        className="pointer-events-none absolute inset-0 z-[1] h-full w-full"
        aria-hidden="true"
      />

      <div
        className="pointer-events-none absolute inset-x-0 bottom-0 z-10 bg-gradient-to-t from-scrim/70 to-transparent px-4 pb-3 pt-8" // design-ok: scrim keeping the name legible over the 3D scene, pre-existing
      >
        <p className="text-sm font-semibold text-on-media">{recruiterName}</p>
        <p className="text-xs text-on-media/80">
          {recruiterRole ?? t(RECRUITER_DISPLAY_ROLE_KEY)}
        </p>
      </div>

      {initState === 'loading' ? (
        <div
          className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-2 bg-scrim/40 backdrop-blur-[2px]" // design-ok: blur dims the scene behind a status, pre-existing
        >
          <div className="h-10 w-10 animate-spin rounded-full border-2 border-accent border-t-transparent" />
          <p className="text-sm font-medium text-on-media">
            {loadDetail ? t(loadDetail) : null}
          </p>
          {loadProgress > 0 ? (
            <p className="text-xs text-on-media/70">
              {formatPercent(loadProgress, intlLocale)}
            </p>
          ) : null}
        </div>
      ) : null}

      {initState === 'error' ? (
        <div
          className="absolute inset-0 z-20 flex items-center justify-center bg-scrim/50 backdrop-blur-[2px]" // design-ok: blur dims the scene behind a status, pre-existing
        >
          <p className="text-sm text-on-media/70">
            {t('recruiter.unavailable')}
          </p>
        </div>
      ) : null}
    </div>
  );
}

export default RecruiterAvatar3D;
