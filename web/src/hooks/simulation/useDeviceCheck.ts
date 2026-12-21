import { useCallback, useEffect, useRef, useState } from 'react';

export type MicState =
  | 'prompt'
  | 'requesting'
  | 'granted'
  | 'denied'
  | 'missing';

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
 * Microphone and camera check before the interview. Nothing leaves the browser
 * here; the streams are stopped when the briefing closes and the room opens
 * its own.
 */
export function useDeviceCheck() {
  const [micState, setMicState] = useState<MicState>('prompt');
  const [micStream, setMicStream] = useState<MediaStream | null>(null);
  const [cameraStream, setCameraStream] = useState<MediaStream | null>(null);
  const [cameraFailed, setCameraFailed] = useState(false);
  const micRef = useRef<MediaStream | null>(null);
  const cameraRef = useRef<MediaStream | null>(null);
  const cameraPendingRef = useRef(false);
  const mountedRef = useRef(true);

  const requestMic = useCallback(async () => {
    setMicState('requesting');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: true,
      });
      if (!mountedRef.current) {
        stopTracks(stream);
        return;
      }
      stopTracks(micRef.current);
      micRef.current = stream;
      setMicStream(stream);
      setMicState('granted');
    } catch (error) {
      if (!mountedRef.current) return;
      const name = (error as DOMException | undefined)?.name;
      setMicState(
        name === 'NotFoundError' || name === 'NotReadableError'
          ? 'missing'
          : 'denied',
      );
    }
  }, []);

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
    requestMic,
    cameraStream,
    cameraFailed,
    toggleCamera,
  };
}
