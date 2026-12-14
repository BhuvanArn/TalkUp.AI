import { latestPhase } from '@/config/interview-phases';
import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  type CallContext,
  clearCallContext,
  readResumableCall,
  saveCallContext,
} from './callContext';
import { useTimeLeft } from './useTimeLeft';

const call: CallContext = {
  applicationId: 'a1',
  personaId: 'louis-moreau',
  cameraOn: true,
  startedAt: 1000,
  phase: 'skills',
  answers: 4,
};

describe('call context', () => {
  afterEach(() => {
    localStorage.clear();
  });

  it('comes back after a reload of the same page', () => {
    localStorage.setItem('currentInterviewID', 'i1');
    saveCallContext(call);

    expect(readResumableCall('a1')).toEqual(call);
    expect(readResumableCall('a2')).toBeNull();
    expect(readResumableCall(null)).toBeNull();
  });

  it('is ignored without a stored interview, or once cleared', () => {
    saveCallContext(call);
    expect(readResumableCall('a1')).toBeNull();

    localStorage.setItem('currentInterviewID', 'i1');
    clearCallContext();
    expect(readResumableCall('a1')).toBeNull();
  });

  it('is ignored when it does not parse', () => {
    localStorage.setItem('currentInterviewID', 'i1');
    for (const raw of ['{', 'null', '{"applicationId":"a1","phase":"x"}']) {
      localStorage.setItem('talkup.simulation.call', raw);
      expect(readResumableCall('a1')).toBeNull();
    }
  });
});

describe('latestPhase', () => {
  it('never goes back', () => {
    expect(latestPhase('skills', 'background')).toBe('skills');
    expect(latestPhase('skills', 'closing')).toBe('closing');
    expect(latestPhase('skills', null)).toBe('skills');
  });
});

describe('useTimeLeft', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('counts down from 15 minutes once the call is live', () => {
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
