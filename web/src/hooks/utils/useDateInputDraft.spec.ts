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
});
