import { clearCallContext } from './callContext';

/**
 * A simulation note typed before its interview exists (or not saved yet when
 * the room closed), kept in this tab until a save with an interview holds it.
 * sessionStorage: this tab only, gone when the tab closes. One key per
 * application (`scope`), so two calls never share a draft.
 */
const NOTE_DRAFT_PREFIX = 'talkup.simulation.noteDraft:';

const draftKey = (scope: string) => `${NOTE_DRAFT_PREFIX}${scope}`;

export function readNoteDraft(scope: string): string {
  try {
    return sessionStorage.getItem(draftKey(scope)) ?? '';
  } catch {
    return '';
  }
}

/** Keeps the text for `scope`; a blank text removes the draft. */
export function writeNoteDraft(scope: string, text: string): void {
  try {
    if (text.trim()) sessionStorage.setItem(draftKey(scope), text);
    else sessionStorage.removeItem(draftKey(scope));
  } catch {
    // Storage blocked: the text stays in memory only.
  }
}

export function clearNoteDraft(scope: string): void {
  writeNoteDraft(scope, '');
}

/**
 * Removes the draft of `scope` once a save holding it succeeded. A newer
 * draft (typed after the saved snapshot) is kept.
 */
export function clearNoteDraftIfSaved(scope: string, saved: string): void {
  const draft = readNoteDraft(scope);
  if (draft && saved.includes(draft.trim())) clearNoteDraft(scope);
}

/** Every application's draft, e.g. on logout. */
export function clearAllNoteDrafts(): void {
  try {
    const keys: string[] = [];
    for (let i = 0; i < sessionStorage.length; i++) {
      const key = sessionStorage.key(i);
      if (key?.startsWith(NOTE_DRAFT_PREFIX)) keys.push(key);
    }
    keys.forEach((key) => sessionStorage.removeItem(key));
  } catch {
    // ignore
  }
}

/**
 * Called on logout: the next account on this tab gets neither the previous
 * user's note drafts nor the call kept for a reload.
 */
export function clearSimulationStorage(): void {
  clearAllNoteDrafts();
  clearCallContext();
}
