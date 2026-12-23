import type { SaveStatusType } from '@/components/molecules/save-status';
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useLeaveNote } from './useLeaveNote';

describe('useLeaveNote (#377)', () => {
  const onLeave = vi.fn();
  const saveNow = vi.fn<() => Promise<boolean>>();
  const hasUnsavedChanges = { current: false };
  const saveTitle = vi.fn<() => Promise<boolean>>();
  const isStillLeaving = vi.fn<() => boolean>();

  const setup = (
    saveStatus: SaveStatusType = 'saving',
    isTitleChanged = false,
  ) =>
    renderHook(
      (props: { saveStatus: SaveStatusType; isTitleChanged: boolean }) =>
        useLeaveNote({
          ...props,
          hasUnsavedChanges,
          saveNow,
          saveTitle,
          isStillLeaving,
          onLeave,
        }),
      { initialProps: { saveStatus, isTitleChanged } },
    );

  beforeEach(() => {
    vi.resetAllMocks();
    vi.useFakeTimers();
    hasUnsavedChanges.current = true;
    saveNow.mockResolvedValue(true);
    saveTitle.mockResolvedValue(true);
    isStillLeaving.mockReturnValue(true);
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

  it('waits for the title', async () => {
    hasUnsavedChanges.current = false;
    let store: (isStored: boolean) => void = () => undefined;
    saveTitle.mockReturnValue(
      new Promise((resolve) => {
        store = resolve;
      }),
    );
    const { result } = setup('saved', true);

    const leaving = result.current.leave();
    await act(() => vi.advanceTimersByTimeAsync(100));
    expect(onLeave).not.toHaveBeenCalled();

    store(true);
    await act(() => leaving);
    expect(onLeave).toHaveBeenCalledTimes(1);
  });

  it('stays for a title that cannot be saved, until it is given up', async () => {
    hasUnsavedChanges.current = false;
    saveTitle.mockResolvedValue(false);
    const { result, rerender } = setup('saved', true);

    await act(() => result.current.leave());
    expect(result.current.isHeld).toBe(true);
    expect(onLeave).not.toHaveBeenCalled();

    rerender({ saveStatus: 'saved', isTitleChanged: false });
    expect(result.current.isHeld).toBe(false);
  });

  it('does not take a double click for an answer', async () => {
    saveNow.mockResolvedValue(false);
    const { result } = setup('error');

    await act(() => result.current.leave());
    await act(() => result.current.leave());
    expect(onLeave).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(1000);
    await act(() => result.current.leave());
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

    await vi.advanceTimersByTimeAsync(1000);
    await act(() => result.current.leave());
    expect(onLeave).toHaveBeenCalledTimes(1);
  });

  it('protects what is typed again once the rest was saved', async () => {
    saveNow.mockResolvedValue(false);
    const { result, rerender } = setup('error');
    await act(() => result.current.leave());
    expect(result.current.isHeld).toBe(true);

    rerender({ saveStatus: 'saved', isTitleChanged: false });
    expect(result.current.isHeld).toBe(false);

    rerender({ saveStatus: 'error', isTitleChanged: false });
    await act(() => result.current.leave());
    expect(onLeave).not.toHaveBeenCalled();
  });

  it('gives up when the person does something else meanwhile', async () => {
    isStillLeaving.mockReturnValue(false);
    const { result } = setup();

    await act(() => result.current.leave());

    expect(onLeave).not.toHaveBeenCalled();
    expect(result.current.isHeld).toBe(false);
  });
});
