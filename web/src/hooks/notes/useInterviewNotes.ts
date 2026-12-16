import type { SaveStatusType } from '@/components/molecules/save-status';
import { htmlToText, textToHtml } from '@/services/notes/htmlText';
import { createNote, getUserNotes, updateNote } from '@/services/notes/http';
import {
  clearNoteDraft,
  clearNoteDraftIfSaved,
  readNoteDraft,
  writeNoteDraft,
} from '@/utils/simulation/noteDraft';
import i18next from 'i18next';
import { useCallback, useEffect, useRef, useState } from 'react';

/** Failed lookups or saves in a row before the timer stops trying. */
const MAX_CONSECUTIVE_FAILURES = 3;
const AUTOSAVE_INTERVAL_MS = 1000;

/**
 * `pending`: text typed before the interview exists, saved once it does.
 * `loadFailed`: the interview's note could not be looked up; nothing is
 * saved until it is (Save, or typing, tries again).
 */
export type InterviewNoteStatus = SaveStatusType | 'pending' | 'loadFailed';

/**
 * A draft found in the tab (a reload, a failed start, a room left early)
 * joined with what is typed now, without repeating it.
 */
function joinDraft(draft: string, typed: string): string {
  if (!draft.trim()) return typed;
  if (!typed.trim() || draft.includes(typed.trim())) return draft;
  if (typed.includes(draft.trim())) return typed;
  return `${draft}\n\n${typed}`;
}

/**
 * Text to show once the interview's note is loaded: the server note is never
 * overwritten, text typed before is added under it unless already there.
 */
function mergePending(serverText: string, pending: string): string {
  if (!pending.trim()) return serverText;
  if (!serverText.trim()) return pending;
  if (serverText.includes(pending.trim())) return serverText;
  return `${serverText}\n\n${pending}`;
}

/**
 * Owns the in-simulation note lifecycle: one note per interview, looked up
 * first, then auto-upserted on a 1s timer. Text typed while interviewID is
 * null is kept (status `pending`, and as a draft in this tab, see
 * `noteDraft`) and saved as soon as the interview exists. Nothing is created
 * before the lookup succeeded: a failed lookup is retried on the next tick.
 */
export const useInterviewNotes = (
  interviewID: string | null,
  draftScope = '',
) => {
  const [initialDraft] = useState(() =>
    interviewID == null ? readNoteDraft(draftScope) : '',
  );
  const [content, setContentState] = useState(initialDraft);
  const [saveStatus, setSaveStatus] = useState<InterviewNoteStatus>(
    initialDraft.trim() ? 'pending' : 'saved',
  );
  const [isLoaded, setIsLoaded] = useState(false);

  const noteIdRef = useRef<string | null>(null);
  const contentRef = useRef(initialDraft);
  const dirtyRef = useRef(initialDraft.trim() !== '');
  const savingRef = useRef(false);
  const failuresRef = useRef(0);
  /** The interview's note was looked up successfully: a create is safe. */
  const loadedRef = useRef(false);
  const lookingUpRef = useRef(false);
  const lookupFailuresRef = useRef(0);
  /** The automatic lookups gave up: the status says so, Save tries again. */
  const lookupFailedRef = useRef(false);
  const lookupRef = useRef<() => Promise<void>>(async () => {});
  /**
   * The stored draft mirrors this editor (read at mount, or written by it):
   * reading it again would bring back text the user has since changed.
   */
  const draftInEditorRef = useRef(interviewID == null);
  /** This editor keeps the draft in sync until a save holds it. */
  const draftOwnedRef = useRef(interviewID == null);
  /** Interview of the previous load, to tell a first id from a switch. */
  const previousIdRef = useRef<string | null>(null);
  const interviewIDRef = useRef(interviewID);
  interviewIDRef.current = interviewID;
  const scopeRef = useRef(draftScope);
  scopeRef.current = draftScope;

  const setContent = useCallback((t: string) => {
    setContentState(t);
    contentRef.current = t;
    dirtyRef.current = true;
    if (interviewIDRef.current == null || draftOwnedRef.current) {
      writeNoteDraft(scopeRef.current, t);
      draftOwnedRef.current = true;
      draftInEditorRef.current = true;
    }
    if (interviewIDRef.current == null) {
      setSaveStatus(t.trim() ? 'pending' : 'saved');
    } else {
      // Typing again gives the lookup and the autosave a new round of tries.
      lookupFailuresRef.current = 0;
      lookupFailedRef.current = false;
      failuresRef.current = 0;
      setSaveStatus('unsaved');
    }
  }, []);

  // A save that holds the draft lets it go; a newer one is kept.
  const releaseDraft = (saved: string) => {
    clearNoteDraftIfSaved(scopeRef.current, saved);
    if (!readNoteDraft(scopeRef.current)) draftOwnedRef.current = false;
  };

  // Look up the interview's existing note (if any), retried by the timer.
  useEffect(() => {
    const switched =
      previousIdRef.current !== null && previousIdRef.current !== interviewID;
    previousIdRef.current = interviewID;
    noteIdRef.current = null;
    loadedRef.current = false;
    setIsLoaded(false);
    lookingUpRef.current = false;
    lookupFailuresRef.current = 0;
    lookupFailedRef.current = false;
    failuresRef.current = 0;
    // Text typed before the first interview id is kept; a switch from one
    // interview to another (or to none) starts from an empty note.
    if (switched) {
      dirtyRef.current = false;
      setContentState('');
      contentRef.current = '';
      setSaveStatus('saved');
    }
    if (interviewID == null) {
      lookupRef.current = async () => {};
      return;
    }
    if (dirtyRef.current) setSaveStatus('unsaved');

    let cancelled = false;
    const lookup = async () => {
      if (cancelled || loadedRef.current || lookingUpRef.current) return;
      lookingUpRef.current = true;
      try {
        const notes = await getUserNotes({ interviewId: interviewID });
        if (cancelled) return;
        const existing = notes[0];
        if (existing) noteIdRef.current = existing.note_id;
        const serverText = existing ? htmlToText(existing.content) : '';
        // Read now: keystrokes made during the lookup are kept. A draft left
        // in this tab by another room is joined, never one this editor
        // already shows (a correction made since would be undone).
        const typed = dirtyRef.current ? contentRef.current : '';
        const pending = draftInEditorRef.current
          ? typed
          : joinDraft(readNoteDraft(scopeRef.current), typed);
        draftInEditorRef.current = true;
        const text = mergePending(serverText, pending);
        setContentState(text);
        contentRef.current = text;
        dirtyRef.current = text !== serverText;
        if (dirtyRef.current) {
          // Kept until a save holds it: a reload before then loses nothing.
          writeNoteDraft(scopeRef.current, text);
          draftOwnedRef.current = true;
        } else {
          clearNoteDraft(scopeRef.current);
          draftOwnedRef.current = false;
        }
        loadedRef.current = true;
        setIsLoaded(true);
        lookupFailuresRef.current = 0;
        lookupFailedRef.current = false;
        setSaveStatus(dirtyRef.current ? 'unsaved' : 'saved');
      } catch (err) {
        if (cancelled) return;
        console.error('Error loading interview notes:', err);
        lookupFailuresRef.current += 1;
        // Said (and Save enabled) only once the timer stops retrying;
        // until then the current status stays.
        if (lookupFailuresRef.current >= MAX_CONSECUTIVE_FAILURES) {
          lookupFailedRef.current = true;
          setSaveStatus('loadFailed');
        }
      } finally {
        if (!cancelled) lookingUpRef.current = false;
      }
    };
    lookupRef.current = lookup;
    void lookup();

    return () => {
      cancelled = true;
      if (!dirtyRef.current || savingRef.current) return;
      // Not looked up yet: creating a note could duplicate the server's.
      // Keep the text in this tab instead.
      if (!loadedRef.current) {
        writeNoteDraft(scopeRef.current, contentRef.current);
        return;
      }
      // Flush unsaved edits for the interview this effect instance was
      // loaded for, before the next run resets noteIdRef/contentRef for
      // the new interviewID. Without this, a live simulation ending
      // (interviewID -> null) mid-edit would silently drop the last
      // ~1s of unsaved content.
      const prevInterviewID = interviewID;
      const prevNoteId = noteIdRef.current;
      const snapshot = contentRef.current;
      // Mark clean immediately so no other cleanup/effect scheduled in
      // this same commit (e.g. the unmount-save effect below, whose
      // deps also change with interviewID) re-fires a redundant save.
      dirtyRef.current = false;
      savingRef.current = true;
      void (async () => {
        try {
          if (prevNoteId) {
            await updateNote(prevNoteId, { content: textToHtml(snapshot) });
          } else {
            await createNote({
              title: i18next.t('app:notes.simulationTitle'),
              content: textToHtml(snapshot),
              interviewId: prevInterviewID,
            });
          }
          // Only a draft this snapshot holds: a newer one is kept.
          clearNoteDraftIfSaved(scopeRef.current, snapshot);
        } catch (err) {
          console.error('Error flushing interview notes on change:', err);
        } finally {
          savingRef.current = false;
        }
      })();
    };
  }, [interviewID]);

  // Core upsert, guarded by the in-flight lock.
  const doSave = useCallback(async () => {
    if (interviewID == null) return;
    if (!loadedRef.current) return;
    if (savingRef.current) return;
    if (!dirtyRef.current) return;

    savingRef.current = true;
    setSaveStatus('saving');
    const snapshot = contentRef.current;
    try {
      if (noteIdRef.current) {
        await updateNote(noteIdRef.current, { content: textToHtml(snapshot) });
      } else {
        const created = await createNote({
          title: i18next.t('app:notes.simulationTitle'),
          content: textToHtml(snapshot),
          interviewId: interviewID,
        });
        noteIdRef.current = created.note_id;
      }
      releaseDraft(snapshot);
      // Only clear dirty if no newer edit happened during the save.
      if (contentRef.current === snapshot) dirtyRef.current = false;
      failuresRef.current = 0;
      setSaveStatus(dirtyRef.current ? 'unsaved' : 'saved');
    } catch (err) {
      console.error('Error saving interview notes:', err);
      failuresRef.current += 1;
      setSaveStatus('error');
    } finally {
      savingRef.current = false;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [interviewID]);

  // 1s timer: the lookup until it succeeds, then the autosave. Each halts
  // after MAX_CONSECUTIVE_FAILURES, until saveNow.
  useEffect(() => {
    if (interviewID == null) return;
    const id = setInterval(() => {
      if (!loadedRef.current) {
        if (lookupFailuresRef.current < MAX_CONSECUTIVE_FAILURES) {
          void lookupRef.current();
        }
        return;
      }
      if (failuresRef.current >= MAX_CONSECUTIVE_FAILURES) return;
      void doSave();
    }, AUTOSAVE_INTERVAL_MS);
    return () => clearInterval(id);
  }, [interviewID, doSave]);

  // Save pending content on unmount.
  useEffect(() => {
    return () => {
      if (dirtyRef.current) void doSave();
    };
  }, [doSave]);

  // Manual save: resets the failure counters and forces one attempt.
  const saveNow = useCallback(async () => {
    failuresRef.current = 0;
    lookupFailuresRef.current = 0;
    if (!loadedRef.current) {
      if (lookupFailedRef.current) {
        lookupFailedRef.current = false;
        setSaveStatus(dirtyRef.current ? 'unsaved' : 'saved');
      }
      await lookupRef.current();
    }
    await doSave();
  }, [doSave]);

  return { content, setContent, saveStatus, saveNow, isLoaded };
};
