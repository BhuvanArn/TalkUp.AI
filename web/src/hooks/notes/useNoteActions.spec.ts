import { act, renderHook } from '@testing-library/react';
import i18next from 'i18next';
import { describe, expect, it, vi } from 'vitest';

import { useNoteActions } from './useNoteActions';

// Mock dependencies
const mocks = vi.hoisted(() => ({
  updateNoteInList: vi.fn(),
  revertNoteInList: vi.fn(),
  deleteNoteFromList: vi.fn(),
  updateNote: vi.fn(),
  deleteNote: vi.fn(),
  toastError: vi.fn(),
}));

vi.mock('@/hooks/notes/useNotesList', () => ({
  useNotesList: () => ({
    updateNoteInList: mocks.updateNoteInList,
    revertNoteInList: mocks.revertNoteInList,
    deleteNoteFromList: mocks.deleteNoteFromList,
  }),
}));

vi.mock('react-hot-toast', () => ({
  default: { error: mocks.toastError },
}));

vi.mock('@/services/notes/http', () => ({
  updateNote: mocks.updateNote,
  deleteNote: mocks.deleteNote,
}));

describe('useNoteActions', () => {
  const mockNote = {
    note_id: '1',
    user_id: 'user-1',
    title: 'Test Note',
    content: 'Content',
    color: 'blue',
    is_favorite: false,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };

  const mockSetNote = vi.fn();

  it('initializes with default state', () => {
    const { result } = renderHook(() =>
      useNoteActions('1', mockNote, mockSetNote),
    );

    expect(result.current.isEditing).toBe(false);
    expect(result.current.editedTitle).toBe('Test Note');
    expect(result.current.showDeleteModal).toBe(false);
    expect(result.current.showColorPicker).toBe(false);
  });

  it('handles title edit mode', () => {
    const { result } = renderHook(() =>
      useNoteActions('1', mockNote, mockSetNote),
    );

    act(() => {
      result.current.handleTitleEdit();
    });

    expect(result.current.isEditing).toBe(true);
  });

  it('cancels title edit', () => {
    const { result } = renderHook(() =>
      useNoteActions('1', mockNote, mockSetNote),
    );

    act(() => {
      result.current.handleTitleEdit();
      result.current.setEditedTitle('New Title');
      result.current.handleTitleCancel();
    });

    expect(result.current.isEditing).toBe(false);
    expect(result.current.editedTitle).toBe('Test Note');
  });

  it('saves title', async () => {
    const { result } = renderHook(() =>
      useNoteActions('1', mockNote, mockSetNote),
    );

    act(() => {
      result.current.handleTitleEdit();
      result.current.setEditedTitle('New Title');
    });

    await act(async () => {
      await result.current.handleTitleSave();
    });

    expect(mocks.updateNoteInList).toHaveBeenCalledWith('1', {
      title: 'New Title',
    });
    expect(mocks.updateNote).toHaveBeenCalledWith('1', { title: 'New Title' });
    expect(result.current.isEditing).toBe(false);
  });

  it.each([
    ['unchanged', 'Test Note'],
    ['empty', '   '],
  ])('closes an %s title without sending it', async (_, title) => {
    mocks.updateNote.mockClear();
    const { result } = renderHook(() =>
      useNoteActions('1', mockNote, mockSetNote),
    );

    act(() => {
      result.current.handleTitleEdit();
      result.current.setEditedTitle(title);
    });

    await act(async () => {
      await result.current.handleTitleSave();
    });

    expect(mocks.updateNote).not.toHaveBeenCalled();
    expect(result.current.isEditing).toBe(false);
    expect(result.current.editedTitle).toBe('Test Note');
  });

  it('says so, keeps the field open and lets the user retry when the title fails to save', async () => {
    mocks.updateNote.mockClear();
    mocks.updateNoteInList.mockClear();
    mocks.toastError.mockClear();
    mockSetNote.mockClear();
    mocks.updateNote
      .mockRejectedValueOnce(new Error('network'))
      .mockResolvedValueOnce(undefined);
    const consoleError = vi
      .spyOn(console, 'error')
      .mockImplementation(() => {});
    const { result } = renderHook(() =>
      useNoteActions('1', mockNote, mockSetNote),
    );

    act(() => {
      result.current.handleTitleEdit();
      result.current.setEditedTitle('New Title');
    });
    await act(async () => {
      await result.current.handleTitleSave();
    });

    expect(mocks.toastError).toHaveBeenCalledWith(
      i18next.t('app:notes.editor.titleSaveError'),
      { id: 'note-title-save-error' },
    );
    expect(mockSetNote).not.toHaveBeenCalled();
    expect(mocks.updateNoteInList).not.toHaveBeenCalled();
    expect(result.current.isEditing).toBe(true);
    expect(result.current.editedTitle).toBe('New Title');
    expect(result.current.isSavingTitle).toBe(false);

    await act(async () => {
      await result.current.handleTitleSave();
    });

    expect(mocks.updateNote).toHaveBeenCalledTimes(2);
    expect(mockSetNote).toHaveBeenCalledWith({
      ...mockNote,
      title: 'New Title',
    });
    expect(result.current.isEditing).toBe(false);
    consoleError.mockRestore();
  });

  it('takes the time of the change from the server (#377)', async () => {
    const updated_at = '2026-12-23T10:00:00.000Z';
    mocks.updateNote.mockResolvedValueOnce({ updated_at });
    mockSetNote.mockClear();
    const { result } = renderHook(() =>
      useNoteActions('1', mockNote, mockSetNote),
    );

    await act(() => result.current.handleColorChange('green'));
    expect(mockSetNote).toHaveBeenLastCalledWith({
      ...mockNote,
      color: 'green',
      updated_at,
    });

    mocks.updateNote.mockResolvedValueOnce({ updated_at });
    act(() => result.current.handleTitleEdit());
    act(() => result.current.setEditedTitle('Renamed'));
    expect(result.current.isTitleChanged).toBe(true);
    await act(async () => {
      expect(await result.current.handleTitleSave()).toBe(true);
    });
    expect(mockSetNote).toHaveBeenLastCalledWith({
      ...mockNote,
      title: 'Renamed',
      updated_at,
    });
  });

  it('says that the title is not stored when its save failed (#377)', async () => {
    const consoleError = vi.spyOn(console, 'error').mockReturnValue();
    mocks.updateNote.mockRejectedValueOnce(new Error('offline'));
    const { result } = renderHook(() =>
      useNoteActions('1', mockNote, mockSetNote),
    );
    act(() => result.current.handleTitleEdit());
    act(() => result.current.setEditedTitle('Renamed'));

    await act(async () => {
      expect(await result.current.handleTitleSave()).toBe(false);
    });
    expect(result.current.isTitleChanged).toBe(true);
    consoleError.mockRestore();
  });

  it('ignores Escape while the title is saving', async () => {
    let resolveSave: () => void = () => {};
    mocks.updateNote.mockClear();
    mocks.updateNote.mockImplementationOnce(
      () => new Promise<void>((resolve) => (resolveSave = resolve)),
    );
    const { result } = renderHook(() =>
      useNoteActions('1', mockNote, mockSetNote),
    );

    act(() => {
      result.current.handleTitleEdit();
      result.current.setEditedTitle('New Title');
    });
    let saving: Promise<boolean> = Promise.resolve(true);
    act(() => {
      saving = result.current.handleTitleSave();
    });
    act(() => {
      result.current.handleTitleCancel();
    });

    expect(result.current.isEditing).toBe(true);
    expect(result.current.editedTitle).toBe('New Title');

    await act(async () => {
      resolveSave();
      await saving;
    });
    expect(result.current.isEditing).toBe(false);
  });

  it('saves the title when the field is left', async () => {
    mocks.updateNote.mockClear();
    mocks.updateNote.mockResolvedValue(undefined);
    const { result } = renderHook(() =>
      useNoteActions('1', mockNote, mockSetNote),
    );

    act(() => {
      result.current.handleTitleEdit();
      result.current.setEditedTitle('Left behind');
    });
    await act(async () => {
      result.current.handleTitleBlur();
    });

    expect(mocks.updateNote).toHaveBeenCalledWith('1', {
      title: 'Left behind',
    });
  });

  it('does not save a title cancelled with Escape when the field then blurs', async () => {
    mocks.updateNote.mockClear();
    const { result } = renderHook(() =>
      useNoteActions('1', mockNote, mockSetNote),
    );

    act(() => {
      result.current.handleTitleEdit();
      result.current.setEditedTitle('Discarded');
    });
    act(() => {
      result.current.handleTitleCancel();
    });
    await act(async () => {
      result.current.handleTitleBlur();
    });

    expect(mocks.updateNote).not.toHaveBeenCalled();
    expect(result.current.editedTitle).toBe('Test Note');
  });

  it('sends the title once when Enter and the blur both save', async () => {
    mocks.updateNote.mockClear();
    let resolve: () => void = () => undefined;
    mocks.updateNote.mockReturnValue(
      new Promise<void>((r) => {
        resolve = r;
      }),
    );
    const { result } = renderHook(() =>
      useNoteActions('1', mockNote, mockSetNote),
    );

    act(() => {
      result.current.handleTitleEdit();
      result.current.setEditedTitle('Once');
    });
    await act(async () => {
      void result.current.handleTitleSave();
      result.current.handleTitleBlur();
      resolve();
    });

    expect(mocks.updateNote).toHaveBeenCalledOnce();
  });

  it('handles color change', async () => {
    const { result } = renderHook(() =>
      useNoteActions('1', mockNote, mockSetNote),
    );

    await act(async () => {
      await result.current.handleColorChange('green');
    });

    expect(mocks.updateNoteInList).toHaveBeenCalledWith('1', {
      color: 'green',
    });
    expect(mocks.updateNote).toHaveBeenCalledWith('1', { color: 'green' });
    expect(result.current.showColorPicker).toBe(false);
  });

  it('handles delete', async () => {
    const { result } = renderHook(() =>
      useNoteActions('1', mockNote, mockSetNote),
    );

    mocks.deleteNote.mockResolvedValue(undefined);

    let success;
    await act(async () => {
      success = await result.current.handleDelete();
    });

    expect(success).toBe(true);
    expect(mocks.deleteNote).toHaveBeenCalledWith('1');
    expect(mocks.deleteNoteFromList).toHaveBeenCalledWith('1');
  });
});
