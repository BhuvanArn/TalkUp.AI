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

  const mockEditor = {
    commands: {
      setContent: vi.fn(),
    },
    getHTML: vi.fn(),
    on: vi.fn(),
    off: vi.fn(),
  };

  beforeEach(() => {
    vi.clearAllMocks();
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

  it('sets editor content on initialization', () => {
    renderHook(() => useNoteAutoSave('note-1', mockNote, mockEditor as any));

    expect(mockEditor.commands.setContent).toHaveBeenCalledWith(
      mockNote.content,
      { emitUpdate: false },
    );
  });

  it('keeps an opened note saved, even once the editor normalised it', async () => {
    // TipTap rewrites the stored HTML: StarterKit's TrailingNode adds an empty
    // paragraph after a note that ends on a heading or a list, in the same
    // silent transaction. The baseline must be what the editor holds.
    mockEditor.getHTML.mockReturnValue('<p>Initial content</p><p></p>');
    const { result } = renderHook(() =>
      useNoteAutoSave('note-1', mockNote, mockEditor as any),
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
});
