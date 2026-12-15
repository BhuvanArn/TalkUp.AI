import { clearCallContext } from './callContext';

/**
 * A simulation note typed before its interview exists, kept in this tab
 * (sessionStorage: gone when the tab closes) until it is saved with an
 * interview. `scope` ties it to the call (the application).
 */
const NOTE_DRAFT_KEY = 'talkup.simulation.noteDraft';

export function readNoteDraft(scope: string): string {
  try {
    const raw = sessionStorage.getItem(NOTE_DRAFT_KEY);
    if (!raw) return '';
    const draft = JSON.parse(raw) as { scope?: unknown; text?: unknown };
    return draft.scope === scope && typeof draft.text === 'string'
      ? draft.text
      : '';
  } catch {
    return '';
  }
}

/** Keeps the text for `scope`; an empty text removes the draft. */
export function writeNoteDraft(scope: string, text: string): void {
  try {
    if (text.trim()) {
      sessionStorage.setItem(NOTE_DRAFT_KEY, JSON.stringify({ scope, text }));
    } else {
      sessionStorage.removeItem(NOTE_DRAFT_KEY);
    }
  } catch {
    // Storage blocked: the text stays in memory until the interview exists.
  }
}

/** Removes the draft of `scope`, or any draft when no scope is given. */
export function clearNoteDraft(scope?: string): void {
  if (scope !== undefined && !readNoteDraft(scope)) return;
  try {
    sessionStorage.removeItem(NOTE_DRAFT_KEY);
  } catch {
    // ignore
  }
}

/**
 * Called on logout: the next account on this tab gets neither the previous
 * user's note draft nor the call kept for a reload.
 */
export function clearSimulationStorage(): void {
  clearNoteDraft();
  clearCallContext();
}
