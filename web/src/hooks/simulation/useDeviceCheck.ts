import {
  openPreferredMic,
  saveMicPreference,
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
  const cameraRef = useRef<MediaStream | null>(null);
  const cameraPendingRef = useRef(false);
  const mountedRef = useRef(true);

  const refreshMics = useCallback(async () => {
    const list = await listMicrophones();
    if (mountedRef.current) setMics(list);
  }, []);

  /** Opens a microphone; false when a later request, or the page, moved on. */
  const openMic = useCallback(
    async (open: () => Promise<MediaStream>): Promise<boolean> => {
      const request = ++micRequestRef.current;
      const isStale = () =>
        !mountedRef.current || request !== micRequestRef.current;
      let stream: MediaStream;
      try {
        stream = await open();
      } catch (error) {
        if (isStale()) return false;
        throw error;
      }
      if (isStale()) {
        stopTracks(stream);
        return false;
      }
      stopTracks(micRef.current);
      micRef.current = stream;
      const [track] = stream.getAudioTracks();
      setMic({ id: track.getSettings().deviceId ?? '', label: track.label });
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

  /** Switches to another microphone; the current one stays if it cannot. */
  const chooseMic = useCallback(
    async (deviceId: string) => {
      setMicSwitchFailed(false);
      try {
        const isOpen = await openMic(() =>
          navigator.mediaDevices.getUserMedia({
            audio: { deviceId: { exact: deviceId } },
          }),
        );
        if (isOpen) {
          saveMicPreference(deviceId === 'default' ? null : deviceId);
        }
      } catch {
        setMicSwitchFailed(true);
        void refreshMics();
      }
    },
    [openMic, refreshMics],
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

  // The microphone in use was unplugged: go on with another one.
  useEffect(() => {
    const track = micStream?.getAudioTracks()[0];
    if (!track) return;
    const onEnded = async () => {
      const permission = await queryMicPermission();
      if (!mountedRef.current || micRef.current !== micStream) return;
      // Access taken back also ends the track: asking again is the user's call.
      if (permission && permission.state !== 'granted') {
        micRef.current = null;
        setMicStream(null);
        setMicState(permission.state === 'denied' ? 'denied' : 'prompt');
        return;
      }
      void requestMic();
    };
    track.addEventListener('ended', onEnded);
    return () => track.removeEventListener('ended', onEnded);
  }, [micStream, requestMic]);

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
