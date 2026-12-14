import { useEffect, useRef, useState } from 'react';

interface UseVideoStreamOptions {
  shouldStartWithMic?: boolean;
  shouldStartWithCamera?: boolean;
  /** Opens the mic, and the camera if wanted, on mount. */
  autoStart?: boolean;
  /** The microphone could not be opened. */
  onError?: () => void;
}

/**
 * Custom hook to manage video stream and call timer.
 *
 * @param options - Configuration options for the video stream
 * @returns {{
 *   videoRef: React.RefObject<HTMLVideoElement>,
 *   isStreaming: boolean,
 *   elapsedTime: number,
 *   toggleStream: () => void
 * }}
 */
export const useVideoStream = (options?: UseVideoStreamOptions) => {
  const {
    shouldStartWithMic = true,
    shouldStartWithCamera = true,
    autoStart = false,
    onError,
  } = options || {};
  const videoRef = useRef<HTMLVideoElement>(null);
  const [isStreaming, setIsStreaming] = useState(false);
  const [elapsedTime, setElapsedTime] = useState(0);
  const shouldStartWithMicRef = useRef(shouldStartWithMic);
  const shouldStartWithCameraRef = useRef(shouldStartWithCamera);
  shouldStartWithMicRef.current = shouldStartWithMic;
  shouldStartWithCameraRef.current = shouldStartWithCamera;
  const onErrorRef = useRef(onError);
  onErrorRef.current = onError;

  const openStream = async (isCancelled: () => boolean) => {
    const audio = {
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: true,
    };
    try {
      // The camera is optional: a refused or absent one must not stop the call.
      const stream = shouldStartWithCameraRef.current
        ? await navigator.mediaDevices
            .getUserMedia({ video: true, audio })
            .catch(() => navigator.mediaDevices.getUserMedia({ audio }))
        : await navigator.mediaDevices.getUserMedia({ audio });

      if (isCancelled()) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }

      stream.getAudioTracks().forEach((track) => {
        track.enabled = shouldStartWithMicRef.current;
      });

      const video = videoRef.current;
      if (video) {
        const previous = video.srcObject;
        if (
          typeof MediaStream !== 'undefined' &&
          previous instanceof MediaStream
        ) {
          previous.getTracks().forEach((track) => track.stop());
        }
        video.srcObject = stream;
        void video.play();
      }
      setIsStreaming(true);
    } catch (error) {
      console.error('Error accessing the microphone:', error);
      if (!isCancelled()) onErrorRef.current?.();
    }
  };

  const stopStream = () => {
    if (videoRef.current?.srcObject) {
      const stream = videoRef.current.srcObject as MediaStream;
      stream.getTracks().forEach((track) => track.stop());
      videoRef.current.srcObject = null;
    }
    setIsStreaming(false);
    setElapsedTime(0);
  };

  const toggleStream = async () => {
    if (isStreaming) {
      stopStream();
    } else {
      await openStream(() => false);
    }
  };

  useEffect(() => {
    if (!autoStart) return;

    let cancelled = false;
    void openStream(() => cancelled);
    return () => {
      cancelled = true;
    };
    // One start per mount. StrictMode cancels the first request before it attaches.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoStart]);

  // Timer effect
  useEffect(() => {
    let interval: NodeJS.Timeout | null = null;

    if (isStreaming) {
      interval = setInterval(() => {
        setElapsedTime((prev) => prev + 1);
      }, 1000);
    }

    return () => {
      if (interval) clearInterval(interval);
    };
  }, [isStreaming]);

  // Cleanup on unmount
  useEffect(() => {
    const video = videoRef.current;
    return () => {
      if (video?.srcObject) {
        const stream = video.srcObject as MediaStream;
        stream.getTracks().forEach((track) => track.stop());
      }
    };
  }, []);

  return {
    videoRef,
    isStreaming,
    elapsedTime,
    toggleStream,
  };
};
