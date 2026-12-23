import type { SaveStatusType } from '@/components/molecules/save-status';
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useLeaveNote } from './useLeaveNote';

describe('useLeaveNote (#377)', () => {
  const onLeave = vi.fn();
  const saveNow = vi.fn<() => Promise<boolean>>();
  const hasUnsavedChanges = { current: false };
  const titleSave: { current: Promise<boolean> | null } = { current: null };

  const setup = (saveStatus: SaveStatusType = 'saving') =>
    renderHook(
      (props: { saveStatus: SaveStatusType }) =>
        useLeaveNote({
          ...props,
          hasUnsavedChanges,
          saveNow,
          isEditingTitle: false,
          titleSave,
          onLeave,
        }),
      { initialProps: { saveStatus } },
    );

  beforeEach(() => {
    vi.resetAllMocks();
    vi.useFakeTimers();
    hasUnsavedChanges.current = true;
    titleSave.current = null;
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('leaves at once when everything is stored', async () => {
    hasUnsavedChanges.current = false;
    const { result } = setup('saved');

    await act(() => result.current.leave());

    expect(saveNow).not.toHaveBeenCalled();
    expect(onLeave).toHaveBeenCalledTimes(1);
  });

  it('waits for the title being saved', async () => {
    hasUnsavedChanges.current = false;
    let store: (isStored: boolean) => void = () => undefined;
    titleSave.current = new Promise((resolve) => {
      store = resolve;
    });
    const { result } = setup('saved');

    const leaving = result.current.leave();
    await act(() => vi.advanceTimersByTimeAsync(100));
    expect(onLeave).not.toHaveBeenCalled();

    store(true);
    await act(() => leaving);
    expect(onLeave).toHaveBeenCalledTimes(1);
  });

  it('stays while the save is not answered, then leaves when asked again', async () => {
    saveNow.mockReturnValue(new Promise(() => undefined));
    const { result } = setup();

    await act(async () => {
      void result.current.leave();
      // Pressed twice in a row: still one attempt.
      void result.current.leave();
      await vi.advanceTimersByTimeAsync(4000);
    });
    expect(result.current.isHeld).toBe(true);
    expect(saveNow).toHaveBeenCalledTimes(1);
    expect(onLeave).not.toHaveBeenCalled();

    await act(() => result.current.leave());
    expect(onLeave).toHaveBeenCalledTimes(1);
  });

  it('protects what is typed again once the rest was saved', async () => {
    saveNow.mockResolvedValue(false);
    const { result, rerender } = setup('error');
    await act(() => result.current.leave());
    expect(result.current.isHeld).toBe(true);

    rerender({ saveStatus: 'saved' });
    expect(result.current.isHeld).toBe(false);

    rerender({ saveStatus: 'error' });
    await act(() => result.current.leave());
    expect(onLeave).not.toHaveBeenCalled();
  });

  it('does not pull back someone who went elsewhere meanwhile', async () => {
    let answer: (isSaved: boolean) => void = () => undefined;
    saveNow.mockReturnValue(
      new Promise((resolve) => {
        answer = resolve;
      }),
    );
    const { result, unmount } = setup();

    const leaving = result.current.leave();
    unmount();
    answer(true);
    await leaving;

    expect(onLeave).not.toHaveBeenCalled();
  });
});
