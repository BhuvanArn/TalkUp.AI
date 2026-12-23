const MIC_STORAGE_KEY = 'talkup.mic';

/** What the briefing checked last; the call opens this one, not the kept one. */
let checkedMicId: string | null = null;

/** Tells the room which microphone to open; null leaves it to the kept one. */
export function setCheckedMic(deviceId: string | null): void {
  checkedMicId = deviceId;
}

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
    // Storage blocked: the pick only serves the coming interview.
  }
}

/**
 * `getUserMedia` on the microphone checked in the briefing, else on the kept
 * one, or on the default one when it is unplugged or taken. `exact` and a second
 * try, because Chrome ignores an `ideal` microphone and opens the default one.
 */
export async function openPreferredMic(constraints: {
  video?: boolean;
  audio: MediaTrackConstraints;
}): Promise<MediaStream> {
  const deviceId = checkedMicId ?? readMicPreference();
  if (deviceId) {
    try {
      return await navigator.mediaDevices.getUserMedia({
        ...constraints,
        audio: { ...constraints.audio, deviceId: { exact: deviceId } },
      });
    } catch (error) {
      const { name } = error as DOMException;
      // Refused: a second try would only ask again.
      if (name === 'NotAllowedError') throw error;
      // Maybe the camera's fault: the caller tries without it, on the same mic.
      if (constraints.video && name !== 'OverconstrainedError') throw error;
    }
  }
  return navigator.mediaDevices.getUserMedia(constraints);
}
