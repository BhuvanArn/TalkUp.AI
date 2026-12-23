const MIC_STORAGE_KEY = 'talkup.mic';

/** Id of the microphone picked on this browser, or null for the default one. */
export function readMicPreference(): string | null {
  try {
    return window.localStorage.getItem(MIC_STORAGE_KEY) || null;
  } catch {
    return null;
  }
}

/** Keeps the pick for the interview and the next ones; null forgets it. */
export function saveMicPreference(deviceId: string | null): void {
  try {
    if (deviceId) window.localStorage.setItem(MIC_STORAGE_KEY, deviceId);
    else window.localStorage.removeItem(MIC_STORAGE_KEY);
  } catch {
    // Storage blocked: the pick lasts as long as the page.
  }
}

/**
 * `getUserMedia` on the picked microphone, or on the default one when it is
 * unplugged or taken. `exact` and a second try, because Chrome ignores an
 * `ideal` microphone and opens the default one.
 */
export async function openPreferredMic(constraints: {
  video?: boolean;
  audio: MediaTrackConstraints;
}): Promise<MediaStream> {
  const deviceId = readMicPreference();
  if (deviceId) {
    try {
      return await navigator.mediaDevices.getUserMedia({
        ...constraints,
        audio: { ...constraints.audio, deviceId: { exact: deviceId } },
      });
    } catch (error) {
      // Refused: a second try would only ask again.
      if ((error as DOMException).name === 'NotAllowedError') throw error;
    }
  }
  return navigator.mediaDevices.getUserMedia(constraints);
}
