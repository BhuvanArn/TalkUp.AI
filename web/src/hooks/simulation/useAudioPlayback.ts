import { isInterviewPhase } from '@/config/interview-phases';
import type { InterviewPhase } from '@/config/interview-phases';
import { useCallback, useEffect, useRef, useState } from 'react';

import type { WebSocketPacket } from './useSimulationWebSocket';
import type { SpeechReveal } from './useWordReveal';

export interface AiAnswer {
  type: string;
  transcription?: string;
  response?: string;
  audio_chunks?: string[];
  simulation_complete?: boolean;
  /** Interview phase id; anything unknown is ignored. */
  phase?: string;
}

export interface AiTranscript {
  /** What the user said, as transcribed by speech-to-text. */
  transcription: string;
  /** The AI's textual reply for this turn. */
  response: string;
  /** The transcription already came as a `candidateTurn`: do not show it twice. */
  transcriptionShownEarly: boolean;
}

/** The candidate's text, sent before the recruiter's reply is ready. */
export interface CandidateTurn {
  id: number;
  text: string;
}

/** A single AI speech turn ready for avatar playback or direct audio output. */
export interface AiSpeechTurn {
  id: number;
  response: string;
  audioChunks: string[];
}

export type AudioPlaybackMode = 'direct' | 'avatar';

export interface UseAudioPlaybackProps {
  message: unknown;
  interviewID?: string | null;
  /** When `avatar`, audio is exposed via `speechTurn` for the 3D avatar to play. */
  playbackMode?: AudioPlaybackMode;
  /** Silences the recruiter's voice without stopping it. */
  muted?: boolean;
  /** False while the socket is down: a reply in progress is lost with it. */
  connected?: boolean;
}

export interface UseAudioPlaybackReturn {
  isAiSpeaking: boolean;
  stopPlayback: () => void;
  error: string | null;
  /** Transcript text from the latest sts_result message, or null. */
  transcript: AiTranscript | null;
  /** Latest early transcription of the candidate, or null. */
  candidateTurn: CandidateTurn | null;
  /** The candidate's text arrived and the recruiter's reply has not. */
  isRecruiterThinking: boolean;
  /** True when the AI has signaled the interview is complete. */
  simulationComplete: boolean;
  /** Last interview phase the AI reported, null before the first. */
  phase: InterviewPhase | null;
  /** Latest decoded AI speech turn for avatar playback (avatar mode only). */
  speechTurn: AiSpeechTurn | null;
  /** Called by the avatar when it starts or stops speaking (avatar mode only). */
  setAvatarSpeaking: (speaking: boolean) => void;
  /** Replays a speech turn through direct Web Audio (fallback recovery). */
  replaySpeechTurnDirect: (turn: AiSpeechTurn) => void;
  /** The recruiter's turn being spoken, for the transcript's word reveal. */
  speechReveal: SpeechReveal | null;
  /** When the voice is heard, on the AudioContext's clock (seconds). */
  getAudioTime: () => number | null;
}

const HANDLED_TYPES = new Set(['sts_result', 'transcription', 'error']);

function asOuterPacket(
  message: unknown,
): Pick<WebSocketPacket, 'type' | 'data'> | null {
  if (!message || typeof message !== 'object') return null;
  const m = message as Record<string, unknown>;
  if (typeof m.type !== 'string' || !HANDLED_TYPES.has(m.type)) return null;
  if (m.type !== 'error' && typeof m.data !== 'string') return null;
  return m as Pick<WebSocketPacket, 'type' | 'data'>;
}

/** Text of a `transcription` packet, or null when it carries none. */
function earlyTranscriptionText(data: unknown): string | null {
  if (typeof data !== 'string') return null;
  try {
    const inner = JSON.parse(data) as { text?: unknown };
    return typeof inner.text === 'string' && inner.text.trim()
      ? inner.text
      : null;
  } catch {
    return null;
  }
}

function base64ToArrayBuffer(base64: string): ArrayBuffer {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

export function useAudioPlayback({
  message,
  interviewID = null,
  playbackMode = 'direct',
  muted = false,
  connected = true,
}: UseAudioPlaybackProps): UseAudioPlaybackReturn {
  const [isAiSpeaking, setIsAiSpeaking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [transcript, setTranscript] = useState<AiTranscript | null>(null);
  const [candidateTurn, setCandidateTurn] = useState<CandidateTurn | null>(
    null,
  );
  const [isRecruiterThinking, setIsRecruiterThinking] = useState(false);
  const [simulationComplete, setSimulationComplete] = useState(false);
  const [speechTurn, setSpeechTurn] = useState<AiSpeechTurn | null>(null);
  const [phase, setPhase] = useState<InterviewPhase | null>(null);
  const [speechReveal, setSpeechReveal] = useState<SpeechReveal | null>(null);

  const audioContextRef = useRef<AudioContext | null>(null);
  const gainRef = useRef<GainNode | null>(null);
  const mutedRef = useRef(muted);
  const activeSourcesRef = useRef<AudioBufferSourceNode[]>([]);
  const lastHandledRef = useRef<unknown>(null);
  const playGenRef = useRef(0);
  const speechTurnIdRef = useRef(0);
  const candidateTurnIdRef = useRef(0);
  /** Text shown early for the turn in progress, until its sts_result. */
  const earlyTranscriptionRef = useRef<string | null>(null);
  const playbackModeRef = useRef(playbackMode);
  const revealIdRef = useRef(0);

  /**
   * Sets the turn the transcript reveals and returns its id. A turn keeps its
   * id from decoding to playback, so a reveal that gave up waiting for the
   * audio (full text shown) does not go back to placeholder bars.
   */
  const startReveal = useCallback(
    (
      text: string,
      startTime: number | null,
      duration = 0,
      id = revealIdRef.current + 1,
    ): number => {
      revealIdRef.current = Math.max(revealIdRef.current, id);
      setSpeechReveal(text ? { id, text, startTime, duration } : null);
      return id;
    },
    [],
  );

  useEffect(() => {
    playbackModeRef.current = playbackMode;
  }, [playbackMode]);

  useEffect(() => {
    mutedRef.current = muted;
    if (gainRef.current) gainRef.current.gain.value = muted ? 0 : 1;
  }, [muted]);

  const setAvatarSpeaking = useCallback((speaking: boolean) => {
    if (playbackModeRef.current === 'avatar') {
      setIsAiSpeaking(speaking);
    }
  }, []);

  const getAudioContext = useCallback((): AudioContext => {
    if (!audioContextRef.current) {
      const ctx = new AudioContext();
      ctx.onstatechange = () => {
        if (playbackModeRef.current === 'direct' && ctx.state !== 'running') {
          setIsAiSpeaking(false);
          // The clock stops and onended may never fire: show the whole turn.
          setSpeechReveal(null);
        }
      };
      const gain = ctx.createGain();
      gain.gain.value = mutedRef.current ? 0 : 1;
      gain.connect(ctx.destination);
      gainRef.current = gain;
      audioContextRef.current = ctx;
    }
    return audioContextRef.current;
  }, []);

  const stopPlayback = useCallback(() => {
    for (const source of activeSourcesRef.current) {
      try {
        source.onended = null;
        source.stop();
      } catch {
        // already stopped
      }
    }
    activeSourcesRef.current = [];
    // Interrupted or failed: the transcript shows the whole turn.
    setSpeechReveal(null);

    if (playbackModeRef.current === 'avatar') {
      setAvatarSpeaking(false);
    } else {
      setIsAiSpeaking(false);
    }
  }, [setAvatarSpeaking]);

  const playAnswer = useCallback(
    async (
      chunks: string[],
      completeAfterPlayback = false,
      response = '',
      revealId?: number,
    ) => {
      const generation = ++playGenRef.current;
      const audioContext = getAudioContext();
      if (audioContext.state === 'suspended') {
        await audioContext.resume();
      }

      const buffers: AudioBuffer[] = [];
      for (const chunk of chunks) {
        try {
          const arrayBuffer = base64ToArrayBuffer(chunk);
          const buffer = await audioContext.decodeAudioData(arrayBuffer);
          buffers.push(buffer);
        } catch {
          // skip undecodable chunk, keep the rest of the answer playing
        }
        if (generation !== playGenRef.current) return;
      }

      if (buffers.length === 0) {
        stopPlayback();
        // Nothing decodable to play, so complete now rather than waiting for an
        // onended that will never fire.
        if (completeAfterPlayback) {
          setSimulationComplete(true);
        }
        return;
      }

      if (generation !== playGenRef.current) return;

      stopPlayback();
      setIsAiSpeaking(true);

      let startTime = audioContext.currentTime;
      const startedRevealId = startReveal(
        response,
        startTime,
        buffers.reduce((sum, buffer) => sum + buffer.duration, 0),
        revealId,
      );
      const scheduled: AudioBufferSourceNode[] = [];
      buffers.forEach((buffer, index) => {
        const source = audioContext.createBufferSource();
        source.buffer = buffer;
        source.connect(gainRef.current ?? audioContext.destination);
        source.start(startTime);
        startTime += buffer.duration;
        if (index === buffers.length - 1) {
          source.onended = () => {
            activeSourcesRef.current = [];
            setIsAiSpeaking(false);
            // Only this turn: a next turn may already be decoding.
            setSpeechReveal((prev) =>
              prev?.id === startedRevealId ? null : prev,
            );
            // Only signal completion once the farewell audio has finished
            // playing, so the workspace doesn't tear down the socket mid-speech.
            if (completeAfterPlayback) {
              setSimulationComplete(true);
            }
          };
        }
        scheduled.push(source);
      });
      activeSourcesRef.current = scheduled;
    },
    [getAudioContext, stopPlayback, startReveal],
  );

  const publishSpeechTurn = useCallback(
    (response: string, chunks: string[]) => {
      if (chunks.length === 0) return;
      speechTurnIdRef.current += 1;
      setSpeechTurn({
        id: speechTurnIdRef.current,
        response,
        audioChunks: chunks,
      });
    },
    [],
  );

  useEffect(() => {
    setSimulationComplete(false);
    setTranscript(null);
    setCandidateTurn(null);
    setIsRecruiterThinking(false);
    setSpeechTurn(null);
    setPhase(null);
    setSpeechReveal(null);
    lastHandledRef.current = null;
    earlyTranscriptionRef.current = null;
  }, [interviewID]);

  // The core drops the reply of a closed socket: nothing will end this wait.
  useEffect(() => {
    if (connected) return;
    setIsRecruiterThinking(false);
    earlyTranscriptionRef.current = null;
  }, [connected]);

  useEffect(() => {
    if (!message || message === lastHandledRef.current) return;
    lastHandledRef.current = message;

    const packet = asOuterPacket(message);
    if (!packet) return;

    if (packet.type === 'transcription') {
      const text = earlyTranscriptionText(packet.data);
      if (!text) return;
      earlyTranscriptionRef.current = text;
      candidateTurnIdRef.current += 1;
      setCandidateTurn({ id: candidateTurnIdRef.current, text });
      setIsRecruiterThinking(true);
      return;
    }

    // Whatever ends the turn ends the wait: a reply, a silent reply, an error.
    const shownEarly = earlyTranscriptionRef.current;
    earlyTranscriptionRef.current = null;
    setIsRecruiterThinking(false);
    if (packet.type === 'error') return;

    setError(null);

    let answer: AiAnswer;
    try {
      answer = JSON.parse(packet.data) as AiAnswer;
    } catch {
      setError('Malformed AI answer payload');
      return;
    }

    const nextPhase = answer.phase;
    if (isInterviewPhase(nextPhase)) {
      setPhase(nextPhase);
    }

    if (answer.transcription || answer.response) {
      const transcriptionShownEarly =
        shownEarly !== null && shownEarly === answer.transcription;
      const next: AiTranscript = {
        transcription: answer.transcription ?? '',
        response: answer.response ?? '',
        transcriptionShownEarly,
      };
      // A replayed message (same texts) is not a new turn, unless its
      // candidate text was just shown: then the reply is due.
      setTranscript((prev) =>
        !transcriptionShownEarly &&
        prev &&
        prev.transcription === next.transcription &&
        prev.response === next.response
          ? prev
          : next,
      );
    }

    const chunks = answer.audio_chunks ?? [];
    if (chunks.length === 0) {
      // No audio: the interview (if complete) can end right away.
      if (answer.simulation_complete) {
        setIsAiSpeaking(false);
        setSimulationComplete(true);
      }
      return;
    }

    publishSpeechTurn(answer.response ?? '', chunks);
    // Hold the words back while the audio decodes: they appear with the voice.
    const revealId = startReveal(answer.response ?? '', null);

    // Always play the recruiter audio directly — the 3D avatar handles visuals only.
    // When this is the closing turn, defer the completion signal until the
    // farewell audio finishes so the workspace doesn't cut it off mid-speech.
    void playAnswer(
      chunks,
      answer.simulation_complete === true,
      answer.response ?? '',
      revealId,
    );
  }, [message, playAnswer, publishSpeechTurn, startReveal]);

  const replaySpeechTurnDirect = useCallback(
    (turn: AiSpeechTurn) => {
      if (turn.audioChunks.length === 0) return;
      void playAnswer(turn.audioChunks, false, turn.response);
    },
    [playAnswer],
  );

  useEffect(() => {
    if (playbackMode === 'avatar') {
      ++playGenRef.current;
      for (const source of activeSourcesRef.current) {
        try {
          source.onended = null;
          source.stop();
        } catch {
          // already stopped
        }
      }
      activeSourcesRef.current = [];
      setSpeechReveal(null);
    }
  }, [playbackMode]);

  const getAudioTime = useCallback((): number | null => {
    const ctx = audioContextRef.current;
    if (!ctx) return null;
    // The voice reaches the speakers `outputLatency` after it is scheduled.
    return ctx.currentTime - (ctx.outputLatency || 0);
  }, []);

  useEffect(() => {
    return () => {
      for (const source of activeSourcesRef.current) {
        try {
          source.onended = null;
          source.stop();
        } catch {
          // already stopped
        }
      }
      activeSourcesRef.current = [];
      if (audioContextRef.current) {
        void audioContextRef.current.close();
        audioContextRef.current = null;
        gainRef.current = null;
      }
    };
  }, []);

  return {
    isAiSpeaking,
    stopPlayback,
    error,
    transcript,
    candidateTurn,
    isRecruiterThinking,
    simulationComplete,
    phase,
    speechTurn,
    setAvatarSpeaking,
    replaySpeechTurnDirect,
    speechReveal,
    getAudioTime,
  };
}
