import { updateNote } from '@/services/notes/http';
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useNoteAutoSave } from './useNoteAutoSave';

// Mock dependencies
vi.mock('@/services/notes/http', () => ({
  updateNote: vi.fn(),
}));

describe('useNoteAutoSave', () => {
  const mockNote = {
    note_id: 'note-1',
    user_id: 'user-1',
    title: 'Test Note',
    content: '<p>Initial content</p>',
    color: 'blue' as const,
    is_favorite: false,
    created_at: '2024-01-01T00:00:00Z',
    updated_at: '2024-01-01T00:00:00Z',
  };

  /** What each `chain()…run()` loaded, and how. */
  type Load = {
    meta: Record<string, unknown>;
    content?: string;
    options?: { emitUpdate?: boolean };
  };
  let loads: Load[] = [];
  const emitUpdate = () =>
    mockEditor.on.mock.calls
      .filter(([event]) => event === 'update')
      .forEach(([, handler]) => handler());

  const mockEditor = {
    // Like TipTap: a load emits `update` to the listeners unless told not to.
    chain: vi.fn(() => {
      const load: Load = { meta: {} };
      const builder = {
        setMeta: (key: string, value: unknown) => {
          load.meta[key] = value;
          return builder;
        },
        setContent: (content: string, options?: { emitUpdate?: boolean }) => {
          load.content = content;
          load.options = options;
          return builder;
        },
        run: () => {
          loads.push(load);
          if (load.options?.emitUpdate !== false) emitUpdate();
          return true;
        },
      };
      return builder;
    }),
    getHTML: vi.fn(),
    on: vi.fn(),
    off: vi.fn(),
  };

  beforeEach(() => {
    vi.clearAllMocks();
    loads = [];
    vi.useFakeTimers();
    // What the editor shows once the note is loaded.
    mockEditor.getHTML.mockReturnValue(mockNote.content);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('initializes with saved status', () => {
    const { result } = renderHook(() =>
      useNoteAutoSave('note-1', mockNote, mockEditor as any),
    );

    expect(result.current.saveStatus).toBe('saved');
    expect(result.current.hasUnsavedChanges.current).toBe(false);
  });

  it('loads the note silently and out of the undo history', () => {
    renderHook(() => useNoteAutoSave('note-1', mockNote, mockEditor as any));

    expect(loads).toEqual([
      {
        meta: { addToHistory: false },
        content: mockNote.content,
        options: { emitUpdate: false },
      },
    ]);
  });

  it('keeps a note saved when it arrives after the editor listens', async () => {
    // As on the page: the editor exists first, the note is fetched after.
    const { result, rerender } = renderHook(
      ({ note }) => useNoteAutoSave('note-1', note, mockEditor as any),
      { initialProps: { note: null as typeof mockNote | null } },
    );
    expect(mockEditor.on).toHaveBeenCalledWith('update', expect.any(Function));

    rerender({ note: mockNote });
    await act(async () => {
      vi.advanceTimersByTime(3000);
    });

    expect(result.current.saveStatus).toBe('saved');
    expect(updateNote).not.toHaveBeenCalled();
  });

  it('keeps an opened note saved, even once the editor normalised it', async () => {
    // TipTap rewrites the stored HTML: StarterKit's TrailingNode appends an
    // empty paragraph after a note that ends on a heading, in a transaction
    // appended to the silent load, so no `update` either. The baseline must
    // be what the editor holds.
    const heading = { ...mockNote, content: '<h1>Title</h1>' };
    mockEditor.getHTML.mockReturnValue('<h1>Title</h1><p></p>');
    const { result } = renderHook(() =>
      useNoteAutoSave('note-1', heading, mockEditor as any),
    );

    // The next `update` is compared with that, not with the stored string.
    const updateHandler = mockEditor.on.mock.calls[0][1];
    act(() => updateHandler());
    await act(async () => {
      vi.advanceTimersByTime(3000);
    });

    expect(result.current.saveStatus).toBe('saved');
    expect(result.current.hasUnsavedChanges.current).toBe(false);
    expect(updateNote).not.toHaveBeenCalled();
  });

  it('keeps unsaved typing when the same note is read again', () => {
    const { rerender } = renderHook(
      ({ note }) => useNoteAutoSave('note-1', note, mockEditor as any),
      { initialProps: { note: mockNote } },
    );
    mockEditor.getHTML.mockReturnValue('<p>Typed</p>');
    act(() => emitUpdate());

    rerender({ note: { ...mockNote, content: '<p>Added by Tali</p>' } });

    expect(loads.map((load) => load.content)).toEqual([mockNote.content]);
  });

  it('keeps unsaved typing in a note that was empty when opened', () => {
    const empty = { ...mockNote, content: '' };
    const { rerender } = renderHook(
      ({ note }) => useNoteAutoSave('note-1', note, mockEditor as any),
      { initialProps: { note: empty } },
    );
    mockEditor.getHTML.mockReturnValue('<p>Typed</p>');
    act(() => emitUpdate());

    rerender({ note: { ...empty, content: '<p>Added by Tali</p>' } });

    expect(loads).toEqual([]);
  });

  it('drops a read of the note older than a save of the typing', async () => {
    // Read sent before the autosave, answered after it: it holds the note
    // without the typing, which is saved and in the editor.
    vi.mocked(updateNote).mockResolvedValueOnce({
      ...mockNote,
      updated_at: '2024-01-01T00:00:05Z',
    });
    const { rerender } = renderHook(
      ({ note }) => useNoteAutoSave('note-1', note, mockEditor as any),
      { initialProps: { note: mockNote } },
    );
    mockEditor.getHTML.mockReturnValue('<p>Typed</p>');
    act(() => emitUpdate());
    await act(async () => {
      vi.advanceTimersByTime(1000);
    });
    expect(updateNote).toHaveBeenCalledTimes(1);

    rerender({
      note: {
        ...mockNote,
        content: '<p>Added by Tali</p>',
        updated_at: '2024-01-01T00:00:03Z',
      },
    });
    expect(loads.map((load) => load.content)).toEqual([mockNote.content]);

    // A read after that save is taken.
    rerender({
      note: {
        ...mockNote,
        content: '<p>Later</p>',
        updated_at: '2024-01-01T00:00:09Z',
      },
    });
    expect(loads.map((load) => load.content)).toEqual([
      mockNote.content,
      '<p>Later</p>',
    ]);
  });

  it('takes a note read again when nothing is unsaved', () => {
    const { rerender } = renderHook(
      ({ note }) => useNoteAutoSave('note-1', note, mockEditor as any),
      { initialProps: { note: mockNote } },
    );

    rerender({ note: { ...mockNote, content: '<p>Added by Tali</p>' } });

    expect(loads.map((load) => load.content)).toEqual([
      mockNote.content,
      '<p>Added by Tali</p>',
    ]);
  });

  it('loads another note even with unsaved typing in the last one', () => {
    const { rerender } = renderHook(
      ({ note }) => useNoteAutoSave(note.note_id, note, mockEditor as any),
      { initialProps: { note: mockNote } },
    );
    mockEditor.getHTML.mockReturnValue('<p>Typed</p>');
    act(() => emitUpdate());

    const other = { ...mockNote, note_id: 'note-2', content: '<p>Other</p>' };
    rerender({ note: other });

    expect(loads.map((load) => load.content)).toEqual([
      mockNote.content,
      '<p>Other</p>',
    ]);
  });

  it('updates status when editor content changes', () => {
    const { result } = renderHook(() =>
      useNoteAutoSave('note-1', mockNote, mockEditor as any),
    );

    // Simulate editor update
    mockEditor.getHTML.mockReturnValue('<p>New content</p>');
    const updateHandler = mockEditor.on.mock.calls[0][1];
    act(() => {
      updateHandler();
    });

    expect(result.current.saveStatus).toBe('unsaved');
    expect(result.current.hasUnsavedChanges.current).toBe(true);
  });

  it('auto-saves after interval', async () => {
    renderHook(() => useNoteAutoSave('note-1', mockNote, mockEditor as any));

    // Trigger update
    mockEditor.getHTML.mockReturnValue('<p>New content</p>');
    const updateHandler = mockEditor.on.mock.calls[0][1];
    act(() => {
      updateHandler();
    });

    // Fast-forward time by 1 second to trigger the interval
    await act(async () => {
      vi.advanceTimersByTime(1000);
    });

    expect(updateNote).toHaveBeenCalledWith('note-1', {
      content: '<p>New content</p>',
    });
  });

  it('tells when the note was last saved, and nothing about another one', async () => {
    const at = '2024-01-02T00:00:00Z';
    vi.mocked(updateNote).mockResolvedValue({ ...mockNote, updated_at: at });
    const { result, rerender } = renderHook(
      ({ id }) => useNoteAutoSave(id, mockNote, mockEditor as any),
      { initialProps: { id: 'note-1' } },
    );
    expect(result.current.savedAt).toBeUndefined();

    mockEditor.getHTML.mockReturnValue('<p>More</p>');
    act(emitUpdate);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1000);
    });

    expect(result.current.savedAt).toBe(at);
    rerender({ id: 'note-2' });
    expect(result.current.savedAt).toBeUndefined();
  });

  it('sends what was typed while a save was out', async () => {
    let resolveFirst: () => void = () => undefined;
    (updateNote as any)
      .mockImplementationOnce(
        () =>
          new Promise<void>((r) => {
            resolveFirst = r;
          }),
      )
      .mockResolvedValue(undefined);
    const { result } = renderHook(() =>
      useNoteAutoSave('note-1', mockNote, mockEditor as any),
    );
    mockEditor.getHTML.mockReturnValue('<p>Bonjour mor</p>');
    const updateHandler = mockEditor.on.mock.calls[0][1];
    act(() => updateHandler());

    await act(async () => {
      vi.advanceTimersByTime(1000);
    });
    // The last keystroke lands while the first save is out.
    mockEditor.getHTML.mockReturnValue('<p>Bonjour more</p>');
    act(() => updateHandler());
    await act(async () => {
      vi.advanceTimersByTime(1000); // no second request while one is out
      resolveFirst();
    });
    expect(updateNote).toHaveBeenCalledTimes(1);
    expect(result.current.saveStatus).toBe('unsaved');

    await act(async () => {
      vi.advanceTimersByTime(1000);
    });
    expect(updateNote).toHaveBeenLastCalledWith('note-1', {
      content: '<p>Bonjour more</p>',
    });
    expect(result.current.saveStatus).toBe('saved');
  });

  it('handles save errors', async () => {
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    (updateNote as any).mockRejectedValue(new Error('Save failed'));

    const { result, unmount } = renderHook(() =>
      useNoteAutoSave('note-1', mockNote, mockEditor as any),
    );

    // Trigger update
    mockEditor.getHTML.mockReturnValue('<p>New content</p>');
    const updateHandler = mockEditor.on.mock.calls[0][1];
    act(() => {
      updateHandler();
    });

    // Fast-forward time by 1 second to trigger the interval
    await act(async () => {
      vi.advanceTimersByTime(1000);
    });

    expect(result.current.saveStatus).toBe('error');

    // Reset mock to avoid errors on unmount
    (updateNote as any).mockResolvedValue(undefined);

    // Clean unmount
    unmount();
    consoleSpy.mockRestore();
  });

  it('saves immediately when saveNow is called', async () => {
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    (updateNote as any).mockResolvedValue(undefined);
    mockEditor.getHTML.mockReturnValue('<p>Immediate content</p>');

    const { result, unmount } = renderHook(() =>
      useNoteAutoSave('note-1', mockNote, mockEditor as any),
    );

    await act(async () => {
      await result.current.saveNow();
    });

    expect(updateNote).toHaveBeenCalledWith('note-1', {
      content: '<p>Immediate content</p>',
    });
    expect(result.current.saveStatus).toBe('saved');

    // Clean unmount to avoid error logs
    unmount();
    consoleSpy.mockRestore();
  });

  it('says that the save before leaving failed, and keeps the text unsaved (#377)', async () => {
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.mocked(updateNote).mockRejectedValue(new Error('offline'));
    const { result, unmount } = renderHook(() =>
      useNoteAutoSave('note-1', mockNote, mockEditor as any),
    );
    mockEditor.getHTML.mockReturnValue('<p>Typed</p>');
    act(() => emitUpdate());

    let isSaved: boolean | undefined;
    await act(async () => {
      isSaved = await result.current.saveNow();
    });

    expect(isSaved).toBe(false);
    expect(result.current.saveStatus).toBe('error');
    expect(result.current.hasUnsavedChanges.current).toBe(true);
    unmount();
    await vi.advanceTimersByTimeAsync(0);
    consoleSpy.mockRestore();
  });

  it('saves after the save already out, and not again on leaving (#377)', async () => {
    let answerFirst: () => void = () => undefined;
    vi.mocked(updateNote)
      .mockReturnValueOnce(
        new Promise((resolve) => {
          answerFirst = () => resolve(undefined as never);
        }),
      )
      .mockResolvedValue(undefined as never);
    const { result, unmount } = renderHook(() =>
      useNoteAutoSave('note-1', mockNote, mockEditor as any),
    );

    mockEditor.getHTML.mockReturnValue('<p>First</p>');
    act(() => emitUpdate());
    await act(async () => vi.advanceTimersByTime(1000));
    expect(updateNote).toHaveBeenCalledTimes(1);

    mockEditor.getHTML.mockReturnValue('<p>Second</p>');
    act(() => emitUpdate());
    let leaving: Promise<boolean> | undefined;
    act(() => {
      leaving = result.current.saveNow();
    });
    expect(updateNote).toHaveBeenCalledTimes(1);

    await act(async () => {
      answerFirst();
      await leaving;
    });
    unmount();
    await vi.advanceTimersByTimeAsync(0);

    expect(vi.mocked(updateNote).mock.calls).toEqual([
      ['note-1', { content: '<p>First</p>' }],
      ['note-1', { content: '<p>Second</p>' }],
    ]);
  });
});
