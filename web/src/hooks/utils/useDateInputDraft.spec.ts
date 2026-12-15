import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { useDateInputDraft } from './useDateInputDraft';

describe('useDateInputDraft', () => {
  it('keeps what is typed, then follows a new saved value', () => {
    const { result, rerender } = renderHook(
      ({ saved }) => useDateInputDraft(saved),
      { initialProps: { saved: '2027-03-10' } },
    );

    act(() => result.current.setDraft('0202-03-10'));
    expect(result.current.draft).toBe('0202-03-10');

    // Saved elsewhere, or rolled back after a failed save.
    rerender({ saved: '2027-08-01' });
    expect(result.current.draft).toBe('2027-08-01');
  });

  it('goes back to the saved date when left half typed, not when complete', () => {
    const { result } = renderHook(() => useDateInputDraft('2027-03-10'));

    act(() => result.current.setDraft('0002-03-10'));
    act(() => result.current.revertIncomplete());
    expect(result.current.draft).toBe('2027-03-10');

    act(() => result.current.setDraft('2027-08-01'));
    act(() => result.current.revertIncomplete());
    expect(result.current.draft).toBe('2027-08-01');
  });

  it('clears half-typed segments on the element when nothing is saved', () => {
    const { result } = renderHook(() => useDateInputDraft(''));
    // The browser reports '' for "01/0" and keeps showing the segments.
    const input = { value: '' } as HTMLInputElement;

    act(() => result.current.revertIncomplete(input));
    expect(input.value).toBe('');
    expect(result.current.draft).toBe('');
  });
});
