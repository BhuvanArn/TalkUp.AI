import { textToHtml } from '@/services/notes/htmlText';
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useInterviewNotes } from './useInterviewNotes';

const getUserNotesMock = vi.hoisted(() => vi.fn());
const createNoteMock = vi.hoisted(() => vi.fn());
const updateNoteMock = vi.hoisted(() => vi.fn());

vi.mock('@/services/notes/http', () => ({
  getUserNotes: getUserNotesMock,
  createNote: createNoteMock,
  updateNote: updateNoteMock,
}));

const noteFor = (content: string) => ({
  note_id: 'n1',
  user_id: 'u1',
  interview_id: 'int-1',
  title: 'Simulation notes',
  content,
  color: 'blue',
  is_favorite: false,
  created_at: '2026-01-01T00:00:00.000Z',
  updated_at: '2026-01-01T00:00:00.000Z',
});

describe('useInterviewNotes', () => {
  beforeEach(() => {
    getUserNotesMock.mockReset().mockResolvedValue([]);
    createNoteMock.mockReset().mockResolvedValue(noteFor('<p></p>'));
    updateNoteMock.mockReset().mockResolvedValue(noteFor('<p></p>'));
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    sessionStorage.clear();
  });

  it('is inert when interviewID is null', () => {
    const { result } = renderHook(() => useInterviewNotes(null));
    expect(getUserNotesMock).not.toHaveBeenCalled();
    expect(result.current.content).toBe('');
  });

  it('loads the existing note for the interview on mount', async () => {
    getUserNotesMock.mockResolvedValue([noteFor('<p>hello</p>')]);
    const { result } = renderHook(() => useInterviewNotes('int-1'));
    await vi.waitFor(() =>
      expect(getUserNotesMock).toHaveBeenCalledWith({ interviewId: 'int-1' }),
    );
    await vi.waitFor(() => expect(result.current.content).toBe('hello'));
  });

  it('creates a note with interviewId and fixed title on first save', async () => {
    const { result } = renderHook(() => useInterviewNotes('int-1'));
    await vi.waitFor(() => expect(getUserNotesMock).toHaveBeenCalled());
    act(() => result.current.setContent('typed'));
    await act(async () => {
      await result.current.saveNow();
    });
    expect(createNoteMock).toHaveBeenCalledWith({
      title: 'Simulation notes',
      content: '<p>typed</p>',
      interviewId: 'int-1',
    });
  });

  it('updates the same note on the second save', async () => {
    createNoteMock.mockResolvedValue(noteFor('<p>typed</p>'));
    const { result } = renderHook(() => useInterviewNotes('int-1'));
    await vi.waitFor(() => expect(getUserNotesMock).toHaveBeenCalled());
    act(() => result.current.setContent('typed'));
    await act(async () => {
      await result.current.saveNow();
    });
    act(() => result.current.setContent('typed more'));
    await act(async () => {
      await result.current.saveNow();
    });
    expect(updateNoteMock).toHaveBeenCalledWith('n1', {
      content: '<p>typed more</p>',
    });
  });

  it('does not save when content is unchanged (dirty gating)', async () => {
    const { result } = renderHook(() => useInterviewNotes('int-1'));
    await vi.waitFor(() => expect(getUserNotesMock).toHaveBeenCalled());
    await act(async () => {
      await result.current.saveNow();
    });
    expect(createNoteMock).not.toHaveBeenCalled();
    expect(updateNoteMock).not.toHaveBeenCalled();
  });

  it('in-flight lock: two saves before create resolves call createNote once', async () => {
    let resolveCreate: (v: unknown) => void = () => {};
    createNoteMock.mockImplementation(
      () =>
        new Promise((res) => {
          resolveCreate = res;
        }),
    );
    const { result } = renderHook(() => useInterviewNotes('int-1'));
    await vi.waitFor(() => expect(getUserNotesMock).toHaveBeenCalled());
    act(() => result.current.setContent('typed'));
    // fire two saves without awaiting the first
    let firstSave: Promise<void>;
    act(() => {
      firstSave = result.current.saveNow();
      void result.current.saveNow();
    });
    resolveCreate(noteFor('<p>typed</p>'));
    await act(async () => {
      await firstSave;
    });
    expect(createNoteMock).toHaveBeenCalledTimes(1);
  });

  it('stops autosaving after 3 consecutive failures until saveNow', async () => {
    createNoteMock.mockRejectedValue(new Error('down'));
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { result } = renderHook(() => useInterviewNotes('int-1'));
    await vi.waitFor(() => expect(getUserNotesMock).toHaveBeenCalled());
    act(() => result.current.setContent('typed'));
    // three autosave ticks, each fails
    for (let i = 0; i < 5; i++) {
      await act(async () => {
        await vi.advanceTimersByTimeAsync(1000);
      });
    }
    expect(createNoteMock).toHaveBeenCalledTimes(3);
    expect(result.current.saveStatus).toBe('error');

    // saveNow resets the failure counter and forces a retry past the cap,
    // even though the timer would otherwise stay halted.
    await act(async () => {
      await result.current.saveNow();
    });
    expect(createNoteMock).toHaveBeenCalledTimes(4);

    consoleSpy.mockRestore();
  });

  it('flushes unsaved edits for the outgoing interview when interviewID changes (no data loss)', async () => {
    const { result, rerender } = renderHook(
      ({ interviewID }) => useInterviewNotes(interviewID),
      { initialProps: { interviewID: 'int-1' as string | null } },
    );
    await vi.waitFor(() => expect(getUserNotesMock).toHaveBeenCalled());

    act(() => result.current.setContent('unsaved edit'));
    expect(createNoteMock).not.toHaveBeenCalled();

    // Simulation stops: interviewID goes to null without unmounting the
    // panel. The pending edit for 'int-1' must be flushed, not dropped.
    await act(async () => {
      rerender({ interviewID: null });
    });

    expect(createNoteMock).toHaveBeenCalledWith({
      title: 'Simulation notes',
      content: '<p>unsaved edit</p>',
      interviewId: 'int-1',
    });
  });

  describe('text typed before the interview exists', () => {
    const DRAFT = 'talkup.simulation.noteDraft:app-1';
    const deferred = () => {
      let resolve: (notes: unknown[]) => void = () => {};
      const promise = new Promise<unknown[]>((res) => {
        resolve = res;
      });
      return { promise, resolve };
    };
    const startWithDraft = (text: string) => {
      const hook = renderHook(
        ({ interviewID }) => useInterviewNotes(interviewID, 'app-1'),
        { initialProps: { interviewID: null as string | null } },
      );
      act(() => hook.result.current.setContent(text));
      return hook;
    };

    it('keeps it as pending and saves it once the interview exists', async () => {
      const { result, rerender } = startWithDraft('early idea');
      expect(result.current.saveStatus).toBe('pending');
      expect(sessionStorage.getItem(DRAFT)).toBe('early idea');

      await act(async () => {
        rerender({ interviewID: 'int-1' });
      });
      await vi.waitFor(() => expect(result.current.saveStatus).toBe('unsaved'));
      expect(result.current.content).toBe('early idea');
      // Kept until a save holds it.
      expect(sessionStorage.getItem(DRAFT)).toBe('early idea');

      await act(async () => {
        await vi.advanceTimersByTimeAsync(1000);
      });
      expect(createNoteMock).toHaveBeenCalledTimes(1);
      expect(createNoteMock).toHaveBeenCalledWith({
        title: 'Simulation notes',
        content: '<p>early idea</p>',
        interviewId: 'int-1',
      });
      expect(result.current.saveStatus).toBe('saved');
      expect(sessionStorage.getItem(DRAFT)).toBeNull();

      // Later ticks do not create it again.
      await act(async () => {
        await vi.advanceTimersByTimeAsync(3000);
      });
      expect(createNoteMock).toHaveBeenCalledTimes(1);
    });

    it('adds it under an existing server note instead of overwriting it', async () => {
      getUserNotesMock.mockResolvedValue([noteFor('<p>from server</p>')]);
      const { result, rerender } = startWithDraft('typed offline');

      await act(async () => {
        rerender({ interviewID: 'int-1' });
      });
      await vi.waitFor(() =>
        expect(result.current.content).toBe('from server\n\ntyped offline'),
      );
      await act(async () => {
        await vi.advanceTimersByTimeAsync(1000);
      });
      expect(createNoteMock).not.toHaveBeenCalled();
      expect(updateNoteMock).toHaveBeenCalledWith('n1', {
        content: textToHtml('from server\n\ntyped offline'),
      });
    });

    it('does not add it twice when the server note already has it', async () => {
      getUserNotesMock.mockResolvedValue([noteFor('<p>already saved</p>')]);
      sessionStorage.setItem(DRAFT, 'already saved');
      const { result, rerender } = renderHook(
        ({ interviewID }) => useInterviewNotes(interviewID, 'app-1'),
        { initialProps: { interviewID: null as string | null } },
      );
      expect(result.current.content).toBe('already saved');

      await act(async () => {
        rerender({ interviewID: 'int-1' });
      });
      await vi.waitFor(() => expect(result.current.saveStatus).toBe('saved'));
      await act(async () => {
        await vi.advanceTimersByTimeAsync(2000);
      });
      expect(result.current.content).toBe('already saved');
      expect(updateNoteMock).not.toHaveBeenCalled();
      expect(createNoteMock).not.toHaveBeenCalled();
      expect(sessionStorage.getItem(DRAFT)).toBeNull();
    });

    it('keeps keystrokes typed while the note is being looked up', async () => {
      const lookup = deferred();
      getUserNotesMock.mockReturnValue(lookup.promise);
      const { result } = renderHook(() => useInterviewNotes('int-1', 'app-1'));
      act(() => result.current.setContent('fast typing'));

      // No save before the lookup: it could duplicate the server's note.
      await act(async () => {
        await vi.advanceTimersByTimeAsync(2000);
      });
      expect(createNoteMock).not.toHaveBeenCalled();

      await act(async () => {
        lookup.resolve([]);
      });
      expect(result.current.content).toBe('fast typing');
      await act(async () => {
        await vi.advanceTimersByTimeAsync(1000);
      });
      expect(createNoteMock).toHaveBeenCalledTimes(1);
    });

    it('keeps a correction made during the lookup, not the stale draft', async () => {
      const lookup = deferred();
      getUserNotesMock.mockReturnValue(lookup.promise);
      const { result, rerender } = startWithDraft('Hello wrld');
      await act(async () => {
        rerender({ interviewID: 'int-1' });
      });
      act(() => result.current.setContent('Hello world'));

      await act(async () => {
        lookup.resolve([]);
      });
      expect(result.current.content).toBe('Hello world');
      await act(async () => {
        await vi.advanceTimersByTimeAsync(1000);
      });
      expect(createNoteMock).toHaveBeenCalledWith(
        expect.objectContaining({ content: '<p>Hello world</p>' }),
      );
      expect(sessionStorage.getItem(DRAFT)).toBeNull();
    });

    it('keeps an erase made during the lookup: the draft does not come back', async () => {
      const lookup = deferred();
      getUserNotesMock.mockReturnValue(lookup.promise);
      const { result, rerender } = startWithDraft('to be erased');
      await act(async () => {
        rerender({ interviewID: 'int-1' });
      });
      act(() => result.current.setContent(''));
      expect(sessionStorage.getItem(DRAFT)).toBeNull();

      await act(async () => {
        lookup.resolve([]);
      });
      expect(result.current.content).toBe('');
      await act(async () => {
        await vi.advanceTimersByTimeAsync(2000);
      });
      expect(createNoteMock).not.toHaveBeenCalled();
    });

    it('creates nothing while the lookup fails, then joins once it succeeds', async () => {
      const consoleSpy = vi
        .spyOn(console, 'error')
        .mockImplementation(() => {});
      getUserNotesMock
        .mockRejectedValueOnce(new Error('down'))
        .mockResolvedValue([noteFor('<p>from server</p>')]);
      const { result, rerender } = startWithDraft('typed early');
      await act(async () => {
        rerender({ interviewID: 'int-1' });
      });
      // One failure: the timer will retry, the status does not change yet.
      expect(result.current.saveStatus).toBe('unsaved');
      expect(result.current.isLoaded).toBe(false);
      expect(createNoteMock).not.toHaveBeenCalled();

      // The next tick looks the note up again, before any save.
      await act(async () => {
        await vi.advanceTimersByTimeAsync(1000);
      });
      expect(getUserNotesMock).toHaveBeenCalledTimes(2);
      expect(result.current.content).toBe('from server\n\ntyped early');
      expect(result.current.isLoaded).toBe(true);
      await act(async () => {
        await vi.advanceTimersByTimeAsync(1000);
      });
      expect(createNoteMock).not.toHaveBeenCalled();
      expect(updateNoteMock).toHaveBeenCalledWith('n1', {
        content: textToHtml('from server\n\ntyped early'),
      });
      consoleSpy.mockRestore();
    });

    it('says the lookup failed only once the retries gave up, until saveNow', async () => {
      const consoleSpy = vi
        .spyOn(console, 'error')
        .mockImplementation(() => {});
      getUserNotesMock.mockRejectedValue(new Error('down'));
      const { result, rerender } = startWithDraft('typed early');
      await act(async () => {
        rerender({ interviewID: 'int-1' });
      });
      expect(result.current.saveStatus).toBe('unsaved');
      await act(async () => {
        await vi.advanceTimersByTimeAsync(1000);
      });
      expect(getUserNotesMock).toHaveBeenCalledTimes(2);
      expect(result.current.saveStatus).toBe('unsaved');
      for (let i = 0; i < 4; i++) {
        await act(async () => {
          await vi.advanceTimersByTimeAsync(1000);
        });
      }
      expect(getUserNotesMock).toHaveBeenCalledTimes(3);
      expect(result.current.saveStatus).toBe('loadFailed');

      // The click alone (no typing) resets the count and looks it up again.
      getUserNotesMock.mockResolvedValue([]);
      await act(async () => {
        await result.current.saveNow();
      });
      expect(getUserNotesMock).toHaveBeenCalledTimes(4);
      expect(createNoteMock).toHaveBeenCalledTimes(1);
      expect(result.current.saveStatus).toBe('saved');
      consoleSpy.mockRestore();
    });

    it('looks the note up again when typing resumes after the lookups gave up', async () => {
      const consoleSpy = vi
        .spyOn(console, 'error')
        .mockImplementation(() => {});
      getUserNotesMock.mockRejectedValue(new Error('down'));
      const { result } = renderHook(() => useInterviewNotes('int-1', 'app-1'));
      for (let i = 0; i < 5; i++) {
        await act(async () => {
          await vi.advanceTimersByTimeAsync(1000);
        });
      }
      expect(getUserNotesMock).toHaveBeenCalledTimes(3);
      expect(result.current.saveStatus).toBe('loadFailed');

      getUserNotesMock.mockResolvedValue([]);
      act(() => result.current.setContent('typed again'));
      expect(result.current.saveStatus).toBe('unsaved');
      await act(async () => {
        await vi.advanceTimersByTimeAsync(1000);
      });
      expect(getUserNotesMock).toHaveBeenCalledTimes(4);
      expect(result.current.isLoaded).toBe(true);
      await act(async () => {
        await vi.advanceTimersByTimeAsync(1000);
      });
      expect(createNoteMock).toHaveBeenCalledTimes(1);
      consoleSpy.mockRestore();
    });

    it('autosaves again when typing resumes after the saves gave up', async () => {
      const consoleSpy = vi
        .spyOn(console, 'error')
        .mockImplementation(() => {});
      createNoteMock.mockRejectedValue(new Error('down'));
      const { result } = renderHook(() => useInterviewNotes('int-1', 'app-1'));
      await vi.waitFor(() => expect(result.current.isLoaded).toBe(true));
      act(() => result.current.setContent('typed'));
      for (let i = 0; i < 5; i++) {
        await act(async () => {
          await vi.advanceTimersByTimeAsync(1000);
        });
      }
      expect(createNoteMock).toHaveBeenCalledTimes(3);

      createNoteMock.mockResolvedValue(noteFor('<p>typed more</p>'));
      act(() => result.current.setContent('typed more'));
      await act(async () => {
        await vi.advanceTimersByTimeAsync(1000);
      });
      expect(createNoteMock).toHaveBeenCalledTimes(4);
      expect(result.current.saveStatus).toBe('saved');
      consoleSpy.mockRestore();
    });

    it('keeps a draft typed after the saved snapshot until a save holds it', async () => {
      let resolveCreate: (v: unknown) => void = () => {};
      createNoteMock.mockImplementationOnce(
        () =>
          new Promise((res) => {
            resolveCreate = res;
          }),
      );
      const { result, rerender } = startWithDraft('first');
      await act(async () => {
        rerender({ interviewID: 'int-1' });
      });
      await vi.waitFor(() => expect(result.current.isLoaded).toBe(true));
      await act(async () => {
        await vi.advanceTimersByTimeAsync(1000);
      });
      expect(createNoteMock).toHaveBeenCalledTimes(1);
      act(() => result.current.setContent('first and second'));
      await act(async () => {
        resolveCreate(noteFor('<p>first</p>'));
      });
      // The save held "first" only: the newer draft stays.
      expect(sessionStorage.getItem(DRAFT)).toBe('first and second');

      await act(async () => {
        await vi.advanceTimersByTimeAsync(1000);
      });
      expect(updateNoteMock).toHaveBeenCalledWith('n1', {
        content: '<p>first and second</p>',
      });
      expect(sessionStorage.getItem(DRAFT)).toBeNull();
    });

    it('gives the text back after a reload or a new start for the same call only', () => {
      sessionStorage.setItem(DRAFT, 'kept in this tab');
      const same = renderHook(() => useInterviewNotes(null, 'app-1'));
      expect(same.result.current.content).toBe('kept in this tab');
      expect(same.result.current.saveStatus).toBe('pending');

      const other = renderHook(() => useInterviewNotes(null, 'app-2'));
      expect(other.result.current.content).toBe('');
      expect(other.result.current.saveStatus).toBe('saved');
    });

    it('joins a draft left in the tab when the room mounts with an interview', async () => {
      getUserNotesMock.mockResolvedValue([noteFor('<p>from server</p>')]);
      sessionStorage.setItem(DRAFT, 'left behind');
      const { result } = renderHook(() => useInterviewNotes('int-1', 'app-1'));
      await vi.waitFor(() =>
        expect(result.current.content).toBe('from server\n\nleft behind'),
      );
      await act(async () => {
        await vi.advanceTimersByTimeAsync(1000);
      });
      expect(updateNoteMock).toHaveBeenCalledWith('n1', {
        content: textToHtml('from server\n\nleft behind'),
      });
      expect(sessionStorage.getItem(DRAFT)).toBeNull();
    });

    it('does not leave a stuck draft after leaving during the lookup', async () => {
      const lookup = deferred();
      getUserNotesMock.mockReturnValueOnce(lookup.promise);
      const first = renderHook(() => useInterviewNotes('int-1', 'app-1'));
      act(() => first.result.current.setContent('typed during lookup'));
      first.unmount();
      // Kept for the next room: saving now could duplicate the server's note.
      expect(sessionStorage.getItem(DRAFT)).toBe('typed during lookup');
      lookup.resolve([]);

      const second = renderHook(() => useInterviewNotes('int-1', 'app-1'));
      await vi.waitFor(() =>
        expect(second.result.current.content).toBe('typed during lookup'),
      );
      await act(async () => {
        await vi.advanceTimersByTimeAsync(1000);
      });
      expect(createNoteMock).toHaveBeenCalledTimes(1);
      expect(sessionStorage.getItem(DRAFT)).toBeNull();
    });

    it('forgets the draft when the text is cleared', () => {
      const { result } = renderHook(() => useInterviewNotes(null, 'app-1'));
      act(() => result.current.setContent('oops'));
      act(() => result.current.setContent(''));
      expect(sessionStorage.getItem(DRAFT)).toBeNull();
      expect(result.current.saveStatus).toBe('saved');
    });
  });
});
