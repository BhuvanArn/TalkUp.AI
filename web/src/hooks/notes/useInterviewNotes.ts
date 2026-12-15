import type { SaveStatusType } from '@/components/molecules/save-status';
import { htmlToText, textToHtml } from '@/services/notes/htmlText';
import { createNote, getUserNotes, updateNote } from '@/services/notes/http';
import i18next from 'i18next';
import { useCallback, useEffect, useRef, useState } from 'react';

const MAX_CONSECUTIVE_FAILURES = 3;
const AUTOSAVE_INTERVAL_MS = 1000;
const DRAFT_KEY = 'talkup.simulation.noteDraft';

/** `pending`: text typed before the interview exists, saved once it does. */
export type InterviewNoteStatus = SaveStatusType | 'pending';

/**
 * The text typed before the interview exists is kept in this tab
 * (sessionStorage), so a reload, or a start that failed and is tried again,
 * gives it back. `scope` ties it to the call (the application).
 */
function readDraft(scope: string): string {
  try {
    const raw = sessionStorage.getItem(DRAFT_KEY);
    if (!raw) return '';
    const draft = JSON.parse(raw) as { scope?: unknown; text?: unknown };
    return draft.scope === scope && typeof draft.text === 'string'
      ? draft.text
      : '';
  } catch {
    return '';
  }
}

function writeDraft(scope: string, text: string): void {
  try {
    if (text.trim()) {
      sessionStorage.setItem(DRAFT_KEY, JSON.stringify({ scope, text }));
    } else {
      sessionStorage.removeItem(DRAFT_KEY);
    }
  } catch {
    // Storage blocked: the text stays in memory until the interview exists.
  }
}

function clearDraft(scope: string): void {
  if (readDraft(scope)) writeDraft(scope, '');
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
 * Owns the in-simulation note lifecycle: one note per interview, loaded on
 * mount and auto-upserted on a 1s timer. Text typed while interviewID is
 * null is kept (status `pending`) and saved as soon as the interview exists.
 */
export const useInterviewNotes = (
  interviewID: string | null,
  draftScope = '',
) => {
  const [initialDraft] = useState(() =>
    interviewID == null ? readDraft(draftScope) : '',
  );
  const [content, setContentState] = useState(initialDraft);
  const [saveStatus, setSaveStatus] = useState<InterviewNoteStatus>(
    initialDraft.trim() ? 'pending' : 'saved',
  );

  const noteIdRef = useRef<string | null>(null);
  const contentRef = useRef(initialDraft);
  const dirtyRef = useRef(initialDraft.trim() !== '');
  const savingRef = useRef(false);
  const failuresRef = useRef(0);
  /** The interview's note was looked up: saving cannot duplicate it. */
  const loadedRef = useRef(false);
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
    if (interviewIDRef.current == null) {
      writeDraft(scopeRef.current, t);
      setSaveStatus(t.trim() ? 'pending' : 'saved');
    } else {
      setSaveStatus('unsaved');
    }
  }, []);

  // Load the interview's existing note (if any).
  useEffect(() => {
    const switched =
      previousIdRef.current !== null && previousIdRef.current !== interviewID;
    previousIdRef.current = interviewID;
    noteIdRef.current = null;
    loadedRef.current = false;
    failuresRef.current = 0;
    // Text typed before the first interview id is kept; a switch from one
    // interview to another (or to none) starts from an empty note.
    if (switched) {
      dirtyRef.current = false;
      setContentState('');
      contentRef.current = '';
      setSaveStatus('saved');
    }
    if (interviewID == null) return;
    if (dirtyRef.current) setSaveStatus('unsaved');

    let cancelled = false;
    (async () => {
      try {
        const notes = await getUserNotes({ interviewId: interviewID });
        if (cancelled) return;
        const existing = notes[0];
        if (existing) noteIdRef.current = existing.note_id;
        const serverText = existing ? htmlToText(existing.content) : '';
        // Read now: keystrokes made during the lookup are kept too.
        const typed = dirtyRef.current ? contentRef.current : '';
        const text = mergePending(serverText, typed);
        setContentState(text);
        contentRef.current = text;
        dirtyRef.current = text !== serverText;
        if (!dirtyRef.current) clearDraft(scopeRef.current);
        setSaveStatus(dirtyRef.current ? 'unsaved' : 'saved');
      } catch (err) {
        if (cancelled) return;
        console.error('Error loading interview notes:', err);
        setSaveStatus('error');
      } finally {
        if (!cancelled) loadedRef.current = true;
      }
    })();
    return () => {
      cancelled = true;
      if (!dirtyRef.current || savingRef.current) return;
      // Not looked up yet: creating a note could duplicate the server's.
      // Keep the text in this tab instead.
      if (!loadedRef.current) {
        writeDraft(scopeRef.current, contentRef.current);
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
          clearDraft(scopeRef.current);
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
      // The text typed before the interview is on the server now.
      clearDraft(scopeRef.current);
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
  }, [interviewID]);

  // 1s autosave timer; halts after MAX_CONSECUTIVE_FAILURES.
  useEffect(() => {
    if (interviewID == null) return;
    const id = setInterval(() => {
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

  // Manual save: resets the failure counter and forces one attempt.
  const saveNow = useCallback(async () => {
    failuresRef.current = 0;
    await doSave();
  }, [doSave]);

  return { content, setContent, saveStatus, saveNow };
};
