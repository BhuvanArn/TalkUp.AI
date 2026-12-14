import { useEffect, useRef, useState } from 'react';

interface UseVideoStreamOptions {
  shouldStartWithMic?: boolean;
  shouldStartWithCamera?: boolean;
  /**
   * Opens the camera and mic on mount. Skipped when an interview is already
   * stored, so a refresh resumes that session instead of starting another.
   */
  autoStart?: boolean;
}

/** Same key as the interview session hook. A stored id means a call to resume. */
const STORED_INTERVIEW_ID_KEY = 'currentInterviewID';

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
  } = options || {};
  const videoRef = useRef<HTMLVideoElement>(null);
  const [isStreaming, setIsStreaming] = useState(false);
  const [elapsedTime, setElapsedTime] = useState(0);
  const shouldStartWithMicRef = useRef(shouldStartWithMic);
  const shouldStartWithCameraRef = useRef(shouldStartWithCamera);
  shouldStartWithMicRef.current = shouldStartWithMic;
  shouldStartWithCameraRef.current = shouldStartWithCamera;

  const openStream = async (isCancelled: () => boolean) => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: true,
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });

      if (isCancelled()) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }

      stream.getAudioTracks().forEach((track) => {
        track.enabled = shouldStartWithMicRef.current;
      });

      if (!shouldStartWithCameraRef.current) {
        stream.getVideoTracks().forEach((track) => {
          track.stop();
          stream.removeTrack(track);
        });
      }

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
      console.error('Error accessing the camera:', error);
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
    if (localStorage.getItem(STORED_INTERVIEW_ID_KEY)) return;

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
