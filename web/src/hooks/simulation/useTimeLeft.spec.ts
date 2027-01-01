import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { useTimeLeft } from './useTimeLeft';

describe('useTimeLeft', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('counts down from 15 minutes once the recruiter arrived', () => {
    vi.useFakeTimers();
    vi.setSystemTime(100_000);
    const { result, rerender } = renderHook(
      ({ startedAt }) => useTimeLeft(startedAt),
      { initialProps: { startedAt: null as number | null } },
    );
    expect(result.current).toBe(900);

    rerender({ startedAt: 100_000 });
    act(() => {
      vi.advanceTimersByTime(61_000);
    });
    expect(result.current).toBe(839);
  });

  it('reads the clock after a reload and stops at zero', () => {
    vi.useFakeTimers();
    vi.setSystemTime(2_000_000);
    const late = renderHook(() => useTimeLeft(2_000_000 - 800_000));
    expect(late.result.current).toBe(100);

    const over = renderHook(() => useTimeLeft(0));
    expect(over.result.current).toBe(0);
  });
});
