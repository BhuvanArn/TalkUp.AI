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
    const DRAFT = 'talkup.simulation.noteDraft';

    it('keeps it as pending and saves it once the interview exists', async () => {
      const { result, rerender } = renderHook(
        ({ interviewID }) => useInterviewNotes(interviewID, 'app-1'),
        { initialProps: { interviewID: null as string | null } },
      );
      act(() => result.current.setContent('early idea'));
      expect(result.current.saveStatus).toBe('pending');
      expect(JSON.parse(sessionStorage.getItem(DRAFT) ?? '{}')).toEqual({
        scope: 'app-1',
        text: 'early idea',
      });

      await act(async () => {
        rerender({ interviewID: 'int-1' });
      });
      await vi.waitFor(() => expect(result.current.saveStatus).toBe('unsaved'));
      expect(result.current.content).toBe('early idea');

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
      const { result, rerender } = renderHook(
        ({ interviewID }) => useInterviewNotes(interviewID, 'app-1'),
        { initialProps: { interviewID: null as string | null } },
      );
      act(() => result.current.setContent('typed offline'));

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
      sessionStorage.setItem(
        DRAFT,
        JSON.stringify({ scope: 'app-1', text: 'already saved' }),
      );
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
      let resolveLookup: (notes: unknown[]) => void = () => {};
      getUserNotesMock.mockImplementation(
        () =>
          new Promise((res) => {
            resolveLookup = res;
          }),
      );
      const { result } = renderHook(() => useInterviewNotes('int-1', 'app-1'));
      act(() => result.current.setContent('fast typing'));

      // No save before the lookup: it could duplicate the server's note.
      await act(async () => {
        await vi.advanceTimersByTimeAsync(2000);
      });
      expect(createNoteMock).not.toHaveBeenCalled();

      await act(async () => {
        resolveLookup([]);
      });
      expect(result.current.content).toBe('fast typing');
      await act(async () => {
        await vi.advanceTimersByTimeAsync(1000);
      });
      expect(createNoteMock).toHaveBeenCalledTimes(1);
    });

    it('gives the text back after a reload or a new start for the same call only', () => {
      sessionStorage.setItem(
        DRAFT,
        JSON.stringify({ scope: 'app-1', text: 'kept in this tab' }),
      );
      const same = renderHook(() => useInterviewNotes(null, 'app-1'));
      expect(same.result.current.content).toBe('kept in this tab');
      expect(same.result.current.saveStatus).toBe('pending');

      const other = renderHook(() => useInterviewNotes(null, 'app-2'));
      expect(other.result.current.content).toBe('');
      expect(other.result.current.saveStatus).toBe('saved');
    });

    it('joins a draft left in the tab when the room mounts with an interview', async () => {
      getUserNotesMock.mockResolvedValue([noteFor('<p>from server</p>')]);
      sessionStorage.setItem(
        DRAFT,
        JSON.stringify({ scope: 'app-1', text: 'left behind' }),
      );
      const { result } = renderHook(() => useInterviewNotes('int-1', 'app-1'));
      await vi.waitFor(() =>
        expect(result.current.content).toBe('from server\n\nleft behind'),
      );
      expect(sessionStorage.getItem(DRAFT)).toBeNull();
      await act(async () => {
        await vi.advanceTimersByTimeAsync(1000);
      });
      expect(updateNoteMock).toHaveBeenCalledWith('n1', {
        content: textToHtml('from server\n\nleft behind'),
      });
    });

    it('does not leave a draft behind after leaving during the lookup', async () => {
      let resolveLookup: (notes: unknown[]) => void = () => {};
      getUserNotesMock.mockImplementationOnce(
        () =>
          new Promise((res) => {
            resolveLookup = res;
          }),
      );
      const first = renderHook(() => useInterviewNotes('int-1', 'app-1'));
      act(() => first.result.current.setContent('typed during lookup'));
      first.unmount();
      // Kept for the next room: saving now could duplicate the server's note.
      expect(JSON.parse(sessionStorage.getItem(DRAFT) ?? '{}').text).toBe(
        'typed during lookup',
      );
      resolveLookup([]);

      const second = renderHook(() => useInterviewNotes('int-1', 'app-1'));
      await vi.waitFor(() =>
        expect(second.result.current.content).toBe('typed during lookup'),
      );
      expect(sessionStorage.getItem(DRAFT)).toBeNull();
      await act(async () => {
        await vi.advanceTimersByTimeAsync(1000);
      });
      expect(createNoteMock).toHaveBeenCalledTimes(1);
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
