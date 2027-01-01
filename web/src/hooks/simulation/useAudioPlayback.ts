import { isInterviewPhase } from '@/config/interview-phases';
import type { InterviewPhase } from '@/config/interview-phases';
import { useCallback, useEffect, useRef, useState } from 'react';

import type { WebSocketPacket } from './useSimulationWebSocket';
import type { RevealSegment, SpeechReveal } from './useWordReveal';

export interface AiAnswer {
  type: string;
  transcription?: string;
  response?: string;
  audio_chunks?: string[];
  simulation_complete?: boolean;
  /** Interview phase id; anything unknown is ignored. */
  phase?: string;
}

/** One sentence of the recruiter's reply, sent as soon as it is spoken. */
interface AiReplyChunk {
  /** Rank of the sentence in its reply, from 0, when the server sends it. */
  index: number | null;
  text: string;
  audioChunks: string[];
}

export interface AiTranscript {
  /** What the user said, as transcribed by speech-to-text. */
  transcription: string;
  /**
   * The AI's textual reply for this turn. Empty when the reply came sentence
   * by sentence: `liveReply` already holds it.
   */
  response: string;
  /** The transcription already came as a `candidateTurn`: do not show it twice. */
  transcriptionShownEarly: boolean;
}

/** The candidate's text, sent before the recruiter's reply is ready. */
export interface CandidateTurn {
  id: number;
  text: string;
  /**
   * The text begins with the candidate's previous one, whose reply was
   * cancelled when they went on speaking (#321): it replaces that one.
   */
  merged?: boolean;
}

/** The recruiter's reply that grows sentence by sentence while she speaks. */
export interface LiveReply {
  /** Same for every sentence of a reply, new for the next reply. */
  id: number;
  /** The sentences received so far, then the whole reply. */
  text: string;
}

/** A single AI speech turn ready for avatar playback or direct audio output. */
export interface AiSpeechTurn {
  id: number;
  response: string;
  audioChunks: string[];
  /** A next sentence of the same reply: it follows the previous turn. */
  continues?: boolean;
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
  /** The recruiter's reply arriving sentence by sentence, or null. */
  liveReply: LiveReply | null;
  /** The candidate's text arrived and the recruiter's reply has not. */
  isRecruiterThinking: boolean;
  /** True when the AI has signaled the interview is complete. */
  simulationComplete: boolean;
  /** The reply being heard is the recruiter's goodbye. */
  isFarewell: boolean;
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

/**
 * A reply whose sentences stop coming (a lost `sts_result`) is given up after
 * this long without news and with none of its audio playing, so the
 * microphone does not stay closed.
 */
export const STREAM_STALL_MS = 20000;

/** A sentence whose audio cannot be decoded shows its words at once. */
const UNDECODED_SEGMENT_SECONDS = 0.01;

const HANDLED_TYPES = new Set([
  'sts_result',
  'sts_chunk',
  'transcription',
  'error',
]);

/** The reply being received sentence by sentence and played in sequence. */
interface ReplyStream {
  revealId: number;
  segments: RevealSegment[];
  text: string;
  /** AudioContext time at which the last scheduled sentence ends. */
  endTime: number;
  /** Decoding and scheduling, one sentence after the other. */
  queue: Promise<void>;
  /** Sentences received and not yet scheduled. */
  decoding: number;
  sources: Set<AudioBufferSourceNode>;
  /** The `sts_result` (or an error) came: no more sentences. */
  finished: boolean;
  completeAfterPlayback: boolean;
  cancelled: boolean;
}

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
function earlyTranscription(
  data: unknown,
): { text: string; merged: boolean } | null {
  if (typeof data !== 'string') return null;
  try {
    const inner = JSON.parse(data) as { text?: unknown; merged?: unknown };
    return typeof inner.text === 'string' && inner.text.trim()
      ? { text: inner.text, merged: inner.merged === true }
      : null;
  } catch {
    return null;
  }
}

/** The sentence of an `sts_chunk` packet, or null when it carries none. */
function replyChunk(data: unknown): AiReplyChunk | null {
  if (typeof data !== 'string') return null;
  try {
    const inner = JSON.parse(data) as {
      index?: unknown;
      text?: unknown;
      audio_chunks?: unknown;
    };
    if (typeof inner.text !== 'string' || !inner.text.trim()) return null;
    const audioChunks = Array.isArray(inner.audio_chunks)
      ? inner.audio_chunks.filter(
          (chunk): chunk is string => typeof chunk === 'string',
        )
      : [];
    const index = typeof inner.index === 'number' ? inner.index : null;
    return { index, text: inner.text.trim(), audioChunks };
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
  const [liveReply, setLiveReply] = useState<LiveReply | null>(null);
  const [isRecruiterThinking, setIsRecruiterThinking] = useState(false);
  const [simulationComplete, setSimulationComplete] = useState(false);
  const [isFarewell, setIsFarewell] = useState(false);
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
  /** The reply arriving sentence by sentence, until its sts_result. */
  const streamRef = useRef<ReplyStream | null>(null);
  const stallTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  /**
   * A reply the stall timer gave up on. Its late sentences and its
   * `sts_result` only finish its text: the microphone is already open.
   */
  const stalledRef = useRef<{ revealId: number; text: string } | null>(null);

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
      setSpeechReveal(
        text ? { id, segments: [{ text, startTime, duration }] } : null,
      );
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

  const clearStallTimer = useCallback(() => {
    if (stallTimerRef.current !== null) {
      clearTimeout(stallTimerRef.current);
      stallTimerRef.current = null;
    }
  }, []);

  /** Drops the reply in progress: no more sentences are scheduled. */
  const cancelStream = useCallback(() => {
    clearStallTimer();
    if (streamRef.current) streamRef.current.cancelled = true;
    streamRef.current = null;
  }, [clearStallTimer]);

  const stopPlayback = useCallback(() => {
    cancelStream();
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
  }, [cancelStream, setAvatarSpeaking]);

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
    (response: string, chunks: string[], continues = false) => {
      if (chunks.length === 0) return;
      speechTurnIdRef.current += 1;
      setSpeechTurn({
        id: speechTurnIdRef.current,
        response,
        audioChunks: chunks,
        ...(continues ? { continues: true } : {}),
      });
    },
    [],
  );

  /**
   * Ends a reply once nothing more will come and its last sentence has been
   * heard: the microphone reopens, the turn shows in full and, after the
   * farewell, the interview completes.
   */
  const settleStream = useCallback((stream: ReplyStream) => {
    if (stream.cancelled || !stream.finished) return;
    if (stream.decoding > 0 || stream.sources.size > 0) return;
    stream.cancelled = true;
    setIsAiSpeaking(false);
    setSpeechReveal((prev) => (prev?.id === stream.revealId ? null : prev));
    if (stream.completeAfterPlayback) setSimulationComplete(true);
  }, []);

  /** No more sentences for this reply: it ends when its audio does. */
  const finishStream = useCallback(
    (completeAfterPlayback = false) => {
      const stream = streamRef.current;
      if (!stream) return false;
      clearStallTimer();
      streamRef.current = null;
      stream.finished = true;
      stream.completeAfterPlayback = completeAfterPlayback;
      settleStream(stream);
      return true;
    },
    [clearStallTimer, settleStream],
  );

  /** Decodes one sentence and plays it right after the previous one. */
  const scheduleSentence = useCallback(
    async (stream: ReplyStream, index: number, chunks: string[]) => {
      const audioContext = getAudioContext();
      if (audioContext.state === 'suspended') {
        await audioContext.resume();
      }
      const buffers: AudioBuffer[] = [];
      for (const chunk of chunks) {
        try {
          buffers.push(
            await audioContext.decodeAudioData(base64ToArrayBuffer(chunk)),
          );
        } catch {
          // skip undecodable chunk, keep the rest of the sentence playing
        }
        if (stream.cancelled) return;
      }
      if (stream.cancelled) return;

      let time = Math.max(audioContext.currentTime, stream.endTime);
      const startTime = time;
      for (const buffer of buffers) {
        const source = audioContext.createBufferSource();
        source.buffer = buffer;
        source.connect(gainRef.current ?? audioContext.destination);
        source.start(time);
        time += buffer.duration;
        stream.sources.add(source);
        activeSourcesRef.current = [...activeSourcesRef.current, source];
        source.onended = () => {
          stream.sources.delete(source);
          activeSourcesRef.current = activeSourcesRef.current.filter(
            (active) => active !== source,
          );
          settleStream(stream);
        };
      }
      stream.endTime = time;
      stream.segments[index] = {
        ...stream.segments[index],
        startTime,
        duration:
          buffers.length > 0 ? time - startTime : UNDECODED_SEGMENT_SECONDS,
      };
      setSpeechReveal({ id: stream.revealId, segments: [...stream.segments] });
    },
    [getAudioContext, settleStream],
  );

  /**
   * Gives the reply up when nothing has come for STREAM_STALL_MS and none of
   * its audio is playing: the microphone reopens, even over a decode that
   * never ends, and what was said stays in the transcript.
   */
  const armStallTimer = useCallback(
    (stream: ReplyStream) => {
      clearStallTimer();
      stallTimerRef.current = setTimeout(() => {
        if (streamRef.current !== stream) return;
        if (stream.sources.size > 0) {
          armStallTimer(stream);
          return;
        }
        stalledRef.current = { revealId: stream.revealId, text: stream.text };
        stopPlayback();
        setIsAiSpeaking(false);
        setSpeechReveal((prev) => (prev?.id === stream.revealId ? null : prev));
      }, STREAM_STALL_MS);
    },
    [clearStallTimer, stopPlayback],
  );

  /** A sentence of the reply arrived: show it and queue its audio. */
  const appendSentence = useCallback(
    (chunk: AiReplyChunk) => {
      let stream = streamRef.current;
      const continues = stream !== null;
      if (!stream) {
        // A new reply replaces whatever was still playing.
        ++playGenRef.current;
        stopPlayback();
        revealIdRef.current += 1;
        stream = {
          revealId: revealIdRef.current,
          segments: [],
          text: '',
          endTime: 0,
          queue: Promise.resolve(),
          decoding: 0,
          sources: new Set(),
          finished: false,
          completeAfterPlayback: false,
          cancelled: false,
        };
        streamRef.current = stream;
        // The microphone stays closed from the first sentence to the last.
        setIsAiSpeaking(true);
      }

      const index = stream.segments.length;
      stream.segments.push({ text: chunk.text, startTime: null, duration: 0 });
      stream.text = stream.text ? `${stream.text} ${chunk.text}` : chunk.text;
      setSpeechReveal({ id: stream.revealId, segments: [...stream.segments] });
      setLiveReply({ id: stream.revealId, text: stream.text });
      publishSpeechTurn(chunk.text, chunk.audioChunks, continues);

      const current = stream;
      current.decoding += 1;
      current.queue = current.queue
        .then(() => scheduleSentence(current, index, chunk.audioChunks))
        .catch(() => {
          // An audio failure loses this sentence's voice, not the reply.
        })
        .finally(() => {
          current.decoding -= 1;
          settleStream(current);
        });

      armStallTimer(current);
    },
    [
      armStallTimer,
      publishSpeechTurn,
      scheduleSentence,
      settleStream,
      stopPlayback,
    ],
  );

  useEffect(() => {
    cancelStream();
    stalledRef.current = null;
    setSimulationComplete(false);
    setIsFarewell(false);
    setTranscript(null);
    setCandidateTurn(null);
    setLiveReply(null);
    setIsRecruiterThinking(false);
    setSpeechTurn(null);
    setPhase(null);
    setSpeechReveal(null);
    lastHandledRef.current = null;
    earlyTranscriptionRef.current = null;
  }, [interviewID, cancelStream]);

  // The core drops the reply of a closed socket: nothing will end this wait.
  useEffect(() => {
    if (connected) return;
    setIsRecruiterThinking(false);
    earlyTranscriptionRef.current = null;
    finishStream();
  }, [connected, finishStream]);

  useEffect(() => {
    if (!message || message === lastHandledRef.current) return;
    lastHandledRef.current = message;

    const packet = asOuterPacket(message);
    if (!packet) return;

    if (packet.type === 'transcription') {
      const early = earlyTranscription(packet.data);
      if (!early) return;
      const { text, merged } = early;
      earlyTranscriptionRef.current = text;
      stalledRef.current = null;
      candidateTurnIdRef.current += 1;
      setCandidateTurn({
        id: candidateTurnIdRef.current,
        text,
        ...(merged ? { merged: true } : {}),
      });
      setIsRecruiterThinking(true);
      return;
    }

    if (packet.type === 'sts_chunk') {
      const chunk = replyChunk(packet.data);
      if (!chunk) return;
      // She speaks: the wait is over, the sts_result will end the turn.
      setIsRecruiterThinking(false);
      const stalled = stalledRef.current;
      if (!streamRef.current && stalled && chunk.index !== 0) {
        // The rest of a reply given up on: its words, not its voice.
        stalled.text = `${stalled.text} ${chunk.text}`;
        setLiveReply({ id: stalled.revealId, text: stalled.text });
        return;
      }
      stalledRef.current = null;
      appendSentence(chunk);
      return;
    }

    // Whatever ends the turn ends the wait: a reply, a silent reply, an error.
    const shownEarly = earlyTranscriptionRef.current;
    earlyTranscriptionRef.current = null;
    setIsRecruiterThinking(false);
    const stalled = stalledRef.current;
    stalledRef.current = null;
    if (packet.type === 'error') {
      // What was said stays said; nothing more will come.
      finishStream();
      return;
    }

    setError(null);

    let answer: AiAnswer;
    try {
      answer = JSON.parse(packet.data) as AiAnswer;
    } catch {
      finishStream();
      setError('Malformed AI answer payload');
      return;
    }

    if (answer.simulation_complete) setIsFarewell(true);

    const nextPhase = answer.phase;
    if (isInterviewPhase(nextPhase)) {
      setPhase(nextPhase);
    }

    const stream = streamRef.current ?? stalled;
    if (stream) {
      // The reply came sentence by sentence: this message only ends it.
      if (answer.response && answer.response !== stream.text) {
        setLiveReply({ id: stream.revealId, text: answer.response });
      }
      if (answer.transcription && shownEarly !== answer.transcription) {
        setTranscript({
          transcription: answer.transcription,
          response: '',
          transcriptionShownEarly: false,
        });
      }
      const complete = answer.simulation_complete === true;
      // A reply given up on has nothing left to play: it ends here.
      if (!finishStream(complete) && complete) setSimulationComplete(true);
      return;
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
      // The core says it again to a call that comes back during the goodbye:
      // the end of its audio ends the interview.
      if (answer.simulation_complete && isFarewell && isAiSpeaking) return;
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
  }, [
    message,
    isFarewell,
    isAiSpeaking,
    appendSentence,
    finishStream,
    playAnswer,
    publishSpeechTurn,
    startReveal,
  ]);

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
      cancelStream();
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
  }, [playbackMode, cancelStream]);

  const getAudioTime = useCallback((): number | null => {
    const ctx = audioContextRef.current;
    if (!ctx) return null;
    // The voice reaches the speakers `outputLatency` after it is scheduled.
    return ctx.currentTime - (ctx.outputLatency || 0);
  }, []);

  useEffect(() => {
    return () => {
      cancelStream();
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
  }, [cancelStream]);

  return {
    isAiSpeaking,
    stopPlayback,
    error,
    transcript,
    candidateTurn,
    liveReply,
    isRecruiterThinking,
    simulationComplete,
    isFarewell,
    phase,
    speechTurn,
    setAvatarSpeaking,
    replaySpeechTurnDirect,
    speechReveal,
    getAudioTime,
  };
}
