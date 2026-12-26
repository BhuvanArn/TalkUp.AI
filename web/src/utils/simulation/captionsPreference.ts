/** Whether the interview room shows the recruiter's words under the video. */
const CAPTIONS_KEY = 'talkup.simulation.captions';

/** Off until asked for: a recruiter in real life comes without captions. */
export function readCaptionsOn(): boolean {
  try {
    return localStorage.getItem(CAPTIONS_KEY) === 'true';
  } catch {
    return false;
  }
}

export function saveCaptionsOn(on: boolean): void {
  try {
    localStorage.setItem(CAPTIONS_KEY, String(on));
  } catch {
    // Private mode or blocked storage: the choice lasts for this call.
  }
}
