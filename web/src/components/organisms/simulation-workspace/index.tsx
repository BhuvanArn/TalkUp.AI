import NotesEditor from '@/components/molecules/notes-editor/notes-editor';
import SimulationQueueBanner from '@/components/molecules/simulation-queue-banner';
import SimulationStepTrack from '@/components/molecules/simulation-step-track';
import SimulationTimeLeft from '@/components/molecules/simulation-time-left';
import InterviewCheatSheet from '@/components/organisms/interview-cheat-sheet';
import type { RecruiterFallbackReasonKey } from '@/components/organisms/recruiter-avatar/types';
import SimulationExitDialog from '@/components/organisms/simulation-exit-dialog';
import SimulationSidePanel from '@/components/organisms/simulation-side-panel';
import SimulationTranscriptionArea from '@/components/organisms/simulation-transcription-area';
import { TranscriptionProps } from '@/components/organisms/simulation-transcription-area/types';
import SimulationVideoArea from '@/components/organisms/simulation-video-area';
import VerbalAnalysisPanel from '@/components/organisms/verbal-analysis-panel';
import { WebSocketDebugPanel } from '@/components/organisms/websocket-debug-panel';
import { latestPhase } from '@/config/interview-phases';
import type { PanelTab } from '@/config/panel-tabs';
import {
  clearAvatarFallbackForced,
  getRecruiterAvatar,
} from '@/config/recruiter-avatar';
import { getRecruiterPersona } from '@/config/recruiter-personas';
import {
  WebSocketPacket,
  useAudioPlayback,
  useAudioStreaming,
  useInterviewSession,
  useInterviewTurn,
  useRecruiterAvatarCapability,
  useSimulationWebSocket,
  useTimeLeft,
  useTurnResume,
  useVerbalAnalysis,
} from '@/hooks/simulation';
import type { CallConnection } from '@/hooks/simulation/useInterviewTurn';
import type { RecruiterAvatarMode } from '@/hooks/simulation/useRecruiterAvatarCapability';
import { useWordReveal } from '@/hooks/simulation/useWordReveal';
import { cn } from '@/utils/cn';
import {
  type CallContext,
  clearCallContext,
  saveCallContext,
} from '@/utils/simulation/callContext';
import {
  SIMULATION_ERROR_KEYS,
  type SimulationErrorKey,
  collectTexts,
  describeSocketClose,
  describeSocketPacket,
} from '@/utils/simulation/simulation-errors';
import { STORAGE_KEYS } from '@/utils/simulation/storage-keys';
import { useBlocker } from '@tanstack/react-router';
import i18next from 'i18next';
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import toast from 'react-hot-toast';
import { useTranslation } from 'react-i18next';
import { ReadyState } from 'react-use-websocket';

const CONNECTION_TOAST_ID = 'sim-connection';

/** Errors that ask the candidate to give their answer again. */
const ANSWER_ERROR_KEYS: ReadonlySet<SimulationErrorKey> = new Set([
  SIMULATION_ERROR_KEYS.timeout,
  SIMULATION_ERROR_KEYS.serviceUnavailable,
  SIMULATION_ERROR_KEYS.unknown,
]);

/**
 * A transcript turn. `liveId` is set on the recruiter's reply that arrives
 * sentence by sentence: the `LiveReply` id whose next sentences grow it.
 */
type TranscriptTurn = TranscriptionProps & { liveId?: number };

export interface SimulationWorkspaceProps {
  /** The call to run, as picked on the briefing or restored after a reload. */
  call: CallContext;
  /** Rejoin the interview stored before a reload instead of creating one. */
  resume?: boolean;
  /** Heading of the room. */
  title: string;
  /** The interview is over, ended by the candidate or by the recruiter. */
  onExit: () => void;
  /** It could not start or be resumed: back to the briefing. */
  onAbort: () => void;
}

/**
 * The interview room: a dark stage with the recruiter, the step track and time
 * left above, the controls under it, and a side panel that pushes the stage.
 */
export function SimulationWorkspace({
  call,
  resume = false,
  title,
  onExit,
  onAbort,
}: SimulationWorkspaceProps) {
  const { t } = useTranslation('app');
  const [context, setContext] = useState(call);
  const { applicationId, personaId } = context;
  const [mediaStream, setMediaStream] = useState<MediaStream | null>(null);
  const [wsError, setWsError] = useState<{
    key: SimulationErrorKey;
    code?: number;
    reason?: string;
  } | null>(null);
  const [connectionAttempts, setConnectionAttempts] = useState(0);
  const [isSpeakerOn, setIsSpeakerOn] = useState(true);
  const [openTab, setOpenTab] = useState<PanelTab | null>(null);
  const [isConfirming, setIsConfirming] = useState(false);
  const [isLeaving, setIsLeaving] = useState(false);
  /** The call is being closed: its socket is down, on purpose. */
  const [isOver, setIsOver] = useState(false);
  const [avatarModeOverride, setAvatarModeOverride] =
    useState<RecruiterAvatarMode | null>(null);
  const [avatarRuntimeFallbackReason, setAvatarRuntimeFallbackReason] =
    useState<RecruiterFallbackReasonKey | null>(null);
  const [transcriptions, setTranscriptions] = useState<TranscriptTurn[]>([]);
  const panelId = useId();
  const panelOpenerRef = useRef<HTMLElement | null>(null);
  const connectRef = useRef<(url?: string) => void>(() => {});
  const disconnectRef = useRef<(code?: number, reason?: string) => void>(
    () => {},
  );
  const sendJsonMessageRef = useRef<(message: object) => void>(() => {});
  const readyStateRef = useRef(ReadyState.CONNECTING);
  const interviewIDRef = useRef<string | null>(null);
  const greetingSentRef = useRef(false);
  const startedRef = useRef(false);
  /** Set when the room unmounts: a late socket close says nothing. */
  const unmountedRef = useRef(false);
  /** Set once the call is over: nothing is saved or blocked after that. */
  const endedRef = useRef(false);
  const persona = getRecruiterPersona(personaId);
  const avatar = getRecruiterAvatar(personaId);
  const firstName = persona.name.split(' ')[0];

  // One toast for a lost connection, however many retries fail. It stays
  // until the socket reopens or the room is left (no blinking every retry).
  const showConnectionError = (
    key: SimulationErrorKey,
    close?: { code: number; reason: string },
  ) => {
    setWsError({ key, ...close });
    // react-use-websocket closes the socket when the room unmounts: that
    // late close must not raise a toast on the next page.
    if (endedRef.current || unmountedRef.current) return;
    toast.error(i18next.t(key), {
      id: CONNECTION_TOAST_ID,
      duration: Infinity,
    });
  };

  const abort = () => {
    if (endedRef.current) return;
    endedRef.current = true;
    toast.dismiss(CONNECTION_TOAST_ID);
    clearCallContext();
    onAbort();
  };

  const handleBeforeDisconnect = useCallback(() => {
    if (
      readyStateRef.current === ReadyState.OPEN &&
      interviewIDRef.current &&
      sendJsonMessageRef.current
    ) {
      sendJsonMessageRef.current({
        type: 'session_end',
        key: import.meta.env.VITE_WEBSOCKET_KEY,
        interview_id: interviewIDRef.current,
        stream_id: interviewIDRef.current,
        format: 'text',
        data: '{}',
        timestamp: Date.now(),
      });
    }
  }, []);

  const {
    isCallActive,
    isQueued,
    queuePosition,
    estimatedWaitSec,
    inputUrl,
    interviewID,
    handleStreamToggle,
  } = useInterviewSession({
    applicationId,
    personaId,
    restore: resume,
    onConnect: (url) => connectRef.current(url),
    onDisconnect: (code, reason) => disconnectRef.current(code, reason),
    onBeforeDisconnect: handleBeforeDisconnect,
    onSessionUnavailable: abort,
  });

  const {
    sendMessage,
    sendJsonMessage,
    sendPing,
    sendSessionStart,
    lastMessage,
    lastJsonMessage,
    readyState,
    connect,
    disconnect,
  } = useSimulationWebSocket({
    defaultUrl: '',
    interviewID,
    onOpen: () => {
      setWsError(null);
      setConnectionAttempts(0);
      toast.dismiss(CONNECTION_TOAST_ID);
    },
    onClose: (event) => {
      greetingSentRef.current = false;
      const key = describeSocketClose(event.code);
      if (key) {
        showConnectionError(key, { code: event.code, reason: event.reason });
      } else if (!endedRef.current) {
        // Closed by the server: the socket does not try again. No toast, the
        // turn line says it if the call is live.
        setWsError({
          key: SIMULATION_ERROR_KEYS.connectionFailed,
          code: event.code,
          reason: event.reason,
        });
      }
    },
    onError: () => {
      setConnectionAttempts((prev) => prev + 1);
      showConnectionError(SIMULATION_ERROR_KEYS.connectionLost);
    },
    onReconnectStop: () =>
      showConnectionError(SIMULATION_ERROR_KEYS.connectionFailed),
  });

  connectRef.current = connect;
  disconnectRef.current = disconnect;
  interviewIDRef.current = interviewID;

  useEffect(() => {
    sendJsonMessageRef.current = sendJsonMessage;
    readyStateRef.current = readyState;
  }, [sendJsonMessage, readyState]);

  useEffect(() => {
    greetingSentRef.current = false;
  }, [interviewID]);

  // A new interview is created once the microphone is live, never before.
  useEffect(() => {
    if (resume || startedRef.current || !mediaStream) return;
    startedRef.current = true;
    void handleStreamToggle(true);
  }, [resume, mediaStream, handleStreamToggle]);

  useEffect(() => {
    if (
      !isCallActive ||
      !interviewID ||
      readyState !== ReadyState.OPEN ||
      greetingSentRef.current
    ) {
      return;
    }
    greetingSentRef.current = true;
    sendPing();
    sendSessionStart();
  }, [isCallActive, interviewID, readyState, sendPing, sendSessionStart]);

  // A reload resumes the call only for the interview it was saved with.
  useEffect(() => {
    if (!interviewID) return;
    setContext((prev) =>
      prev.interviewId === interviewID
        ? prev
        : { ...prev, interviewId: interviewID },
    );
  }, [interviewID]);

  useEffect(() => {
    if (!endedRef.current) saveCallContext(context);
  }, [context]);

  const handleAudioPacket = useCallback((packet: WebSocketPacket) => {
    if (readyStateRef.current === ReadyState.OPEN) {
      sendJsonMessageRef.current(packet);
    }
  }, []);

  const { mode: detectedAvatarMode, fallbackReason: capabilityFallbackReason } =
    useRecruiterAvatarCapability();

  const effectiveAvatarMode = avatarModeOverride ?? detectedAvatarMode;

  const {
    isAiSpeaking,
    transcript,
    candidateTurn,
    liveReply,
    isRecruiterThinking,
    speechTurn,
    simulationComplete,
    phase: reportedPhase,
    speechReveal,
    getAudioTime,
  } = useAudioPlayback({
    message: lastJsonMessage,
    interviewID,
    muted: !isSpeakerOn,
    connected: readyState === ReadyState.OPEN,
  });

  // The candidate took their answer back by speaking again after a pause:
  // its reply is cancelled and the rest of the answer is answered with it.
  const sendTurnCancel = useCallback((turnId: string) => {
    if (readyStateRef.current !== ReadyState.OPEN || !interviewIDRef.current) {
      return;
    }
    sendJsonMessageRef.current({
      type: 'turn_cancel',
      key: import.meta.env.VITE_WEBSOCKET_KEY,
      interview_id: interviewIDRef.current,
      stream_id: interviewIDRef.current,
      turn_id: turnId,
      format: 'text',
      data: '{}',
      timestamp: Date.now(),
    });
  }, []);

  const {
    isAwaitingReply,
    isAnswering,
    isResuming,
    onUtteranceSent,
    onSpeechConfirmed,
    keepShortUtterance,
  } = useTurnResume({
    message: lastJsonMessage,
    interviewID,
    connected: readyState === ReadyState.OPEN,
    sendCancel: sendTurnCancel,
  });

  // A wait left over from a call that ended is not shown, nor one the
  // candidate cancelled by going on.
  const isRecruiterWaiting = isRecruiterThinking && isCallActive && !isResuming;

  let connection: CallConnection = 'opening';
  if (wsError?.key === SIMULATION_ERROR_KEYS.connectionFailed) {
    connection = 'gone';
  } else if (wsError) {
    connection = 'retrying';
  } else if (isCallActive && readyState === ReadyState.OPEN) {
    connection = 'open';
  }

  const { turn, hasArrived, isFloorOpen } = useInterviewTurn({
    message: lastJsonMessage,
    connection,
    hasStarted: context.startedAt !== null,
    isAiSpeaking,
    isAwaitingReply,
    isAnswering,
    isRecruiterThinking: isRecruiterWaiting,
  });

  // The time left runs from the greeting, like the interview's own clock on
  // the server: the connection does not eat into the fifteen minutes. A
  // greeting played again, before any answer, starts it again.
  useEffect(() => {
    if (!hasArrived) return;
    setContext((prev) =>
      prev.startedAt === null || (prev.answers === 0 && isAiSpeaking)
        ? { ...prev, startedAt: Date.now() }
        : prev,
    );
    // Read at the arrival: the first words come with it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasArrived]);

  // Once the call is over, every turn shows in full.
  const reveal = useWordReveal(
    isCallActive ? speechReveal : null,
    getAudioTime,
  );

  useEffect(() => {
    if (!reportedPhase) return;
    setContext((prev) => {
      const phase = latestPhase(prev.phase, reportedPhase);
      return phase === prev.phase ? prev : { ...prev, phase };
    });
  }, [reportedPhase]);

  const handleAvatarFallbackRequest = useCallback(
    (reasonKey: RecruiterFallbackReasonKey) => {
      setAvatarModeOverride('fallback');
      setAvatarRuntimeFallbackReason(reasonKey);
    },
    [],
  );
  const runtimeFallbackReason = avatarRuntimeFallbackReason
    ? t(avatarRuntimeFallbackReason)
    : null;

  const { analysis } = useVerbalAnalysis({
    message: lastJsonMessage,
    interviewID,
  });

  useEffect(() => {
    if (!interviewID) return;
    setTranscriptions([]);
    clearAvatarFallbackForced();
    setAvatarModeOverride(null);
    setAvatarRuntimeFallbackReason(null);
  }, [interviewID]);

  // These effects must not depend on `t`: its identity changes on every
  // language switch, which would replay the last turn and the toasts. Turns
  // keep only `isIA` (the speaker is translated at render) and the toasts
  // translate with `i18next.t` when they fire.
  // The candidate's text comes before the reply: show it right away.
  useEffect(() => {
    if (!candidateTurn) return;
    const turn: TranscriptTurn = { isIA: false, text: candidateTurn.text };
    if (candidateTurn.merged) {
      // The rest of an answer cut by a pause: it completes the text already
      // shown, which counted as the answer.
      setTranscriptions((prev) => {
        const last = prev[prev.length - 1];
        if (!last || last.isIA) return [...prev, turn];
        return [...prev.slice(0, -1), turn];
      });
      return;
    }
    setTranscriptions((prev) => [...prev, turn]);
    setContext((prev) => ({ ...prev, answers: prev.answers + 1 }));
  }, [candidateTurn]);

  // The recruiter's reply shows from its first sentence and grows with the
  // next ones, in place.
  useEffect(() => {
    if (!liveReply) return;
    setTranscriptions((prev) => {
      const index = prev.findIndex((turn) => turn.liveId === liveReply.id);
      const turn: TranscriptTurn = {
        isIA: true,
        text: liveReply.text,
        liveId: liveReply.id,
      };
      if (index < 0) return [...prev, turn];
      if (prev[index].text === liveReply.text) return prev;
      const next = [...prev];
      next[index] = turn;
      return next;
    });
  }, [liveReply]);

  useEffect(() => {
    if (!transcript) return;
    const turns: TranscriptionProps[] = [];
    if (transcript.transcription && !transcript.transcriptionShownEarly) {
      turns.push({ isIA: false, text: transcript.transcription });
      setContext((prev) => ({ ...prev, answers: prev.answers + 1 }));
    }
    if (transcript.response) {
      turns.push({ isIA: true, text: transcript.response });
    }
    if (turns.length > 0) {
      setTranscriptions((prev) => [...prev, ...turns]);
    }
  }, [transcript]);

  // The room can unmount without ending the call (a redirect): no toast left.
  useEffect(() => {
    unmountedRef.current = false;
    return () => {
      unmountedRef.current = true;
      toast.dismiss(CONNECTION_TOAST_ID);
    };
  }, []);

  const endCall = async () => {
    endedRef.current = true;
    setIsOver(true);
    toast.dismiss(CONNECTION_TOAST_ID);
    clearCallContext();
    await handleStreamToggle(false);
  };

  // The recruiter said goodbye: end once the farewell has been heard.
  useEffect(() => {
    if (!simulationComplete || isAiSpeaking || endedRef.current) return;
    toast.success(i18next.t('app:simulations.toasts.interviewEnded'));
    void endCall().then(onExit);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [simulationComplete, isAiSpeaking]);

  useEffect(() => {
    if (!lastJsonMessage || typeof lastJsonMessage !== 'object') return;
    const packet = lastJsonMessage as Record<string, unknown>;
    const type = packet.type;
    if (type !== 'error' && type !== 'warning') return;

    // The packet's own text comes from the server, untranslated: show the key.
    const key = describeSocketPacket(packet);
    if (key === SIMULATION_ERROR_KEYS.unknown) {
      // Only the packet's kind and error texts: no ids, keys or audio.
      console.warn('Unknown simulation error packet', {
        type,
        code: packet.code,
        texts: collectTexts(packet),
      });
    }
    // Before the recruiter came, these would ask for an answer again when none
    // was given: the turn line says what to do.
    if (context.startedAt === null && ANSWER_ERROR_KEYS.has(key)) return;
    toast.error(i18next.t(key));
    // Read when the message comes: a later start does not replay the toast.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lastJsonMessage]);

  const {
    isListening,
    isSpeaking,
    isRecording,
    packetsSent,
    supportedMimeType,
    error: audioError,
  } = useAudioStreaming({
    stream: mediaStream,
    interviewID,
    onAudioPacket: handleAudioPacket,
    isActive: isFloorOpen && !simulationComplete,
    onSpeechConfirmed,
    onUtteranceSent,
    keepShortUtterance,
  });

  const secondsLeft = useTimeLeft(context.startedAt);

  // Leaving the page during the call asks first, like the "Leave" button.
  const blocker = useBlocker({
    // A change of search params stays on the room, and an expired session has
    // to reach the login page.
    shouldBlockFn: ({ current, next }) =>
      !endedRef.current &&
      next.pathname !== current.pathname &&
      next.pathname !== '/login',
    enableBeforeUnload: () => !endedRef.current,
    withResolver: true,
  });
  const isNavigating = blocker.status === 'blocked';

  // Without a microphone there is no call: a resumed interview is ended too.
  const handleMediaError = async () => {
    if (endedRef.current) return;
    toast.error(i18next.t('app:simulations.toasts.micUnavailable'));
    const hasInterview =
      interviewIDRef.current ||
      (resume && localStorage.getItem(STORAGE_KEYS.INTERVIEW_ID));
    if (!hasInterview) {
      abort();
      return;
    }
    await endCall();
    onAbort();
  };

  const stay = () => {
    if (isLeaving) return;
    setIsConfirming(false);
    blocker.reset?.();
  };

  const leave = async () => {
    setIsLeaving(true);
    await endCall();
    if (blocker.status === 'blocked') blocker.proceed();
    else onExit();
  };

  const togglePanel = (tab: PanelTab) => {
    if (!openTab) {
      panelOpenerRef.current = document.activeElement as HTMLElement | null;
    }
    setOpenTab((current) => (current === tab ? null : tab));
  };
  const closePanel = () => {
    setOpenTab(null);
    panelOpenerRef.current?.focus();
  };

  let overlay = null;
  if (isQueued) {
    overlay = (
      <SimulationQueueBanner
        queuePosition={queuePosition}
        estimatedWaitSec={estimatedWaitSec}
      />
    );
  } else if (!isCallActive) {
    overlay = (
      <p
        role="status"
        className="text-body-l text-on-media flex items-center gap-3"
      >
        <span
          aria-hidden="true"
          className="border-on-media h-5 w-5 animate-spin rounded-full border-2 border-t-transparent motion-reduce:animate-none"
        />
        {t('simulations.room.connecting', { name: firstName })}
      </p>
    );
  }

  return (
    <div
      className={cn(
        'bg-night text-on-media relative grid h-full min-h-[32rem] grid-cols-[minmax(0,1fr)] grid-rows-[auto_minmax(0,1fr)_auto] text-left',
        openTab && 'lg:grid-cols-[minmax(0,1fr)_22.5rem]',
      )}
    >
      <header className="col-span-full row-start-1 flex min-h-18 flex-wrap items-center justify-between gap-x-6 gap-y-2 px-4 py-3 lg:flex-nowrap lg:px-6">
        <h1 className="text-button-m max-w-80 min-w-0 truncate xl:max-w-96">
          {title}
        </h1>
        <div className="order-last flex w-full min-w-0 lg:order-none lg:w-auto lg:max-w-3xl lg:flex-1">
          <SimulationStepTrack phase={context.phase} />
        </div>
        <SimulationTimeLeft
          secondsLeft={secondsLeft}
          recruiterName={firstName}
        />
      </header>

      <SimulationVideoArea
        startWithCamera={context.cameraOn}
        isAiSpeaking={isAiSpeaking}
        isAwaitingAiResponse={isAwaitingReply}
        // After the farewell, the floor is nobody's.
        turn={isCallActive && !isOver && !simulationComplete ? turn : null}
        isFloorOpen={isFloorOpen}
        speechTurn={speechTurn}
        recruiterName={persona.name}
        recruiterRole={t(persona.roleKey)}
        portraitUrl={avatar.portraitUrl}
        avatarUrl={avatar.modelUrl}
        avatarTuning={avatar.tuning}
        avatarMode={effectiveAvatarMode}
        avatarFallbackReason={runtimeFallbackReason ?? capabilityFallbackReason}
        onAvatarFallbackRequest={handleAvatarFallbackRequest}
        onStreamChange={setMediaStream}
        onMediaError={() => void handleMediaError()}
        onSpeakerChange={setIsSpeakerOn}
        onCameraChange={(cameraOn) =>
          setContext((prev) => ({ ...prev, cameraOn }))
        }
        openTab={openTab}
        panelId={panelId}
        onTogglePanel={togglePanel}
        onLeave={() => setIsConfirming(true)}
        overlay={overlay}
      />

      <SimulationSidePanel
        id={panelId}
        tab={openTab}
        onTabChange={setOpenTab}
        onClose={closePanel}
        content={{
          transcript: (
            <SimulationTranscriptionArea
              transcriptions={transcriptions}
              recruiterName={persona.name}
              isRecruiterThinking={isRecruiterWaiting}
              reveal={reveal}
            />
          ),
          notes: (
            <NotesEditor interviewID={interviewID} draftScope={applicationId} />
          ),
          cheatSheet: (
            <InterviewCheatSheet
              applicationId={applicationId}
              interviewId={interviewID}
              active={openTab === 'cheatSheet'}
            />
          ),
          analysis: (
            <>
              <VerbalAnalysisPanel analysis={analysis} />
              {import.meta.env.VITE_SHOW_WS_DEBUG === 'true' && (
                <WebSocketDebugPanel
                  inputUrl={inputUrl}
                  readyState={readyState}
                  isCallActive={isCallActive}
                  sendMessage={sendMessage}
                  sendJsonMessage={sendJsonMessage}
                  sendPing={sendPing}
                  lastMessage={lastMessage}
                  lastJsonMessage={lastJsonMessage}
                  isListening={isListening}
                  isSpeaking={isSpeaking}
                  isRecording={isRecording}
                  packetsSent={packetsSent}
                  supportedMimeType={supportedMimeType}
                  audioError={audioError}
                  wsError={
                    wsError &&
                    `${i18next.t(wsError.key)}${
                      wsError.code === undefined
                        ? ''
                        : ` ${t('wsDebug.closeCode', {
                            code: wsError.code,
                            reason: wsError.reason || '—',
                          })}`
                    }`
                  }
                  connectionAttempts={connectionAttempts}
                />
              )}
            </>
          ),
        }}
      />

      {isConfirming || isNavigating ? (
        <SimulationExitDialog
          recruiterName={firstName}
          secondsLeft={secondsLeft}
          answers={context.answers}
          isNavigating={isNavigating}
          isLeaving={isLeaving}
          onStay={stay}
          onLeave={() => void leave()}
        />
      ) : null}
    </div>
  );
}
