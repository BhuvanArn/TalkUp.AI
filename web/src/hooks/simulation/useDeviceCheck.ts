import {
  openPreferredMic,
  saveMicPreference,
  setCheckedMic,
} from '@/utils/simulation/micPreference';
import { useCallback, useEffect, useRef, useState } from 'react';

export type MicState =
  | 'prompt'
  | 'requesting'
  | 'granted'
  | 'denied'
  | 'missing';

export interface Microphone {
  id: string;
  /** Name given by the system; empty when the browser hides it. */
  label: string;
}

function stopTracks(stream: MediaStream | null) {
  stream?.getTracks().forEach((track) => track.stop());
}

/** Id of the microphone of a stream; empty when the browser hides it. */
function micIdOf(stream: MediaStream | null): string | null {
  const track = stream?.getAudioTracks()[0];
  return track ? (track.getSettings().deviceId ?? '') : null;
}

/** Permissions API state, or null where the browser does not expose it. */
async function queryMicPermission(): Promise<PermissionStatus | null> {
  try {
    return (
      (await navigator.permissions?.query({
        name: 'microphone' as PermissionName,
      })) ?? null
    );
  } catch {
    return null;
  }
}

/**
 * The microphones to choose from. Chrome lists two aliases beside the real
 * ones: "default", kept because it follows the system's choice, and
 * "communications", dropped.
 */
async function listMicrophones(): Promise<Microphone[]> {
  try {
    const devices = await navigator.mediaDevices.enumerateDevices();
    const mics = devices
      .filter(
        ({ kind, deviceId }) =>
          kind === 'audioinput' && deviceId && deviceId !== 'communications',
      )
      .map(({ deviceId, label }) => ({ id: deviceId, label }));
    const real = mics.filter(({ id }) => id !== 'default');
    // One microphone and its alias are no choice.
    return real.length === 1 ? real : mics;
  } catch {
    return [];
  }
}

/**
 * Microphone and camera check before the interview. Nothing leaves the browser
 * here; the streams are stopped when the briefing closes and the room opens
 * its own.
 */
export function useDeviceCheck() {
  const [micState, setMicState] = useState<MicState>('prompt');
  const [micStream, setMicStream] = useState<MediaStream | null>(null);
  const [mics, setMics] = useState<Microphone[]>([]);
  const [mic, setMic] = useState<Microphone | null>(null);
  const [micSwitchFailed, setMicSwitchFailed] = useState(false);
  const [cameraStream, setCameraStream] = useState<MediaStream | null>(null);
  const [cameraFailed, setCameraFailed] = useState(false);
  const micRef = useRef<MediaStream | null>(null);
  // Only the last request counts: a slow one must not undo a later choice.
  const micRequestRef = useRef(0);
  // A choice still opening: losing the old microphone must not cancel it.
  const isChoosingRef = useRef(false);
  const cameraRef = useRef<MediaStream | null>(null);
  const cameraPendingRef = useRef(false);
  const mountedRef = useRef(true);

  const refreshMics = useCallback(async () => {
    const list = await listMicrophones();
    if (mountedRef.current) setMics(list);
  }, []);

  /**
   * Opens a microphone. False when a later request took over, or when it failed
   * after the page was left.
   */
  const openMic = useCallback(
    async (open: () => Promise<MediaStream>): Promise<boolean> => {
      const request = ++micRequestRef.current;
      const isLast = () => request === micRequestRef.current;
      const isStale = () => !mountedRef.current || !isLast();
      let stream: MediaStream;
      try {
        stream = await open();
      } catch (error) {
        if (isStale()) return false;
        throw error;
      }
      if (isStale()) {
        stopTracks(stream);
        // Opened after the start button: still what the candidate chose.
        return isLast();
      }
      stopTracks(micRef.current);
      micRef.current = stream;
      const [track] = stream.getAudioTracks();
      const id = micIdOf(stream) ?? '';
      setCheckedMic(id);
      setMic({ id, label: track.label });
      setMicStream(stream);
      setMicState('granted');
      // The browser gives the names only once a microphone is open.
      void refreshMics();
      return true;
    },
    [refreshMics],
  );

  const requestMic = useCallback(async () => {
    setMicState('requesting');
    setMicSwitchFailed(false);
    isChoosingRef.current = false;
    // Back to the kept microphone, if it is there again.
    setCheckedMic(null);
    try {
      await openMic(() => openPreferredMic({ audio: {} }));
    } catch (error) {
      stopTracks(micRef.current);
      micRef.current = null;
      setMicStream(null);
      const name = (error as DOMException | undefined)?.name;
      setMicState(
        name === 'NotFoundError' || name === 'NotReadableError'
          ? 'missing'
          : 'denied',
      );
    }
  }, [openMic]);

  /** The microphone in use stopped by itself: go on with another one. */
  const replaceMic = useCallback(async () => {
    const ended = micRef.current;
    const permission = await queryMicPermission();
    if (!mountedRef.current || micRef.current !== ended) return;
    // Access taken back also ends the track: asking again is the user's call.
    if (permission && permission.state !== 'granted') {
      micRef.current = null;
      setMicStream(null);
      setMicState(permission.state === 'denied' ? 'denied' : 'prompt');
      return;
    }
    if (!isChoosingRef.current) void requestMic();
  }, [requestMic]);

  /** Switches to another microphone; the current one stays if it cannot. */
  const chooseMic = useCallback(
    async (deviceId: string) => {
      setMicSwitchFailed(false);
      isChoosingRef.current = true;
      // Before it opens: the interview may start in the meantime.
      setCheckedMic(deviceId);
      try {
        const isKept = await openMic(() =>
          navigator.mediaDevices.getUserMedia({
            audio: { deviceId: { exact: deviceId } },
          }),
        );
        if (isKept) {
          isChoosingRef.current = false;
          saveMicPreference(deviceId === 'default' ? null : deviceId);
        }
      } catch {
        isChoosingRef.current = false;
        setCheckedMic(micIdOf(micRef.current));
        if (micRef.current?.getAudioTracks()[0].readyState === 'ended') {
          void replaceMic();
          return;
        }
        setMicSwitchFailed(true);
        void refreshMics();
      }
    },
    [openMic, refreshMics, replaceMic],
  );

  const toggleCamera = useCallback(async () => {
    // A second stream would replace the first one without stopping it.
    if (cameraPendingRef.current) return;
    setCameraFailed(false);
    if (cameraRef.current) {
      stopTracks(cameraRef.current);
      cameraRef.current = null;
      setCameraStream(null);
      return;
    }
    cameraPendingRef.current = true;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: true,
      });
      if (!mountedRef.current) {
        stopTracks(stream);
        return;
      }
      cameraRef.current = stream;
      setCameraStream(stream);
    } catch {
      if (mountedRef.current) setCameraFailed(true);
    } finally {
      cameraPendingRef.current = false;
    }
  }, []);

  useEffect(() => {
    const { mediaDevices } = navigator;
    const onChange = () => {
      if (micRef.current) void refreshMics();
    };
    mediaDevices?.addEventListener?.('devicechange', onChange);
    return () => mediaDevices?.removeEventListener?.('devicechange', onChange);
  }, [refreshMics]);

  useEffect(() => {
    const track = micStream?.getAudioTracks()[0];
    if (!track) return;
    const onEnded = () => {
      if (micRef.current === micStream) void replaceMic();
    };
    track.addEventListener('ended', onEnded);
    return () => track.removeEventListener('ended', onEnded);
  }, [micStream, replaceMic]);

  // An access already given shows as given, with its level meter, without a
  // click. A change made in the browser's own settings is followed too.
  useEffect(() => {
    mountedRef.current = true;
    let status: PermissionStatus | null = null;

    const apply = () => {
      if (!status || !mountedRef.current) return;
      if (status.state === 'granted') {
        if (!micRef.current) void requestMic();
        return;
      }
      stopTracks(micRef.current);
      micRef.current = null;
      setMicStream(null);
      setMicState(status.state === 'denied' ? 'denied' : 'prompt');
    };

    const watchPermission = async () => {
      const result = await queryMicPermission();
      if (!result || !mountedRef.current) return;
      status = result;
      status.onchange = apply;
      if (status.state !== 'prompt') apply();
    };
    void watchPermission();

    return () => {
      mountedRef.current = false;
      if (status) status.onchange = null;
      stopTracks(micRef.current);
      stopTracks(cameraRef.current);
      micRef.current = null;
      cameraRef.current = null;
    };
  }, [requestMic]);

  return {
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
  };
}
