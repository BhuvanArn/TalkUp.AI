import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { pathWritingSince, useWaitStage, waitStage } from './useWaitStage';

describe('waitStage', () => {
  it('goes down by tens, then soon, then late', () => {
    expect(waitStage(0, 40)).toBe(40);
    expect(waitStage(9.9, 40)).toBe(40);
    expect(waitStage(10, 40)).toBe(30);
    expect(waitStage(39.9, 40)).toBe(10);
    expect(waitStage(40, 40)).toBe('soon');
    expect(waitStage(54.9, 40)).toBe('soon');
    expect(waitStage(55, 40)).toBe('late');
  });

  it('never says more than the estimate', () => {
    expect(waitStage(-30, 40)).toBe(40);
  });
});

describe('pathWritingSince', () => {
  const started = Date.parse('2026-12-24T10:00:00.000Z');
  const since = (requestedAt: number) =>
    pathWritingSince('2026-12-24T10:00:00.000Z', requestedAt);

  it('counts from the start the server gives, so a reload does not start again', () => {
    expect(since(started + 25_000)).toBe(started);
  });

  it('counts from the request when that start is too old, or not given', () => {
    expect(since(started + 180_000)).toBe(started + 180_000);
    expect(pathWritingSince(null, 1_000)).toBe(1_000);
    expect(pathWritingSince(undefined, 1_000)).toBe(1_000);
  });

  it('counts from the request when the clock of the device is behind', () => {
    expect(since(started - 60_000)).toBe(started - 60_000);
  });
});

describe('useWaitStage', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('follows the time that passes', () => {
    const since = Date.now();
    const { result } = renderHook(() => useWaitStage(since, 20));
    expect(result.current).toBe(20);
    act(() => vi.advanceTimersByTime(12_000));
    expect(result.current).toBe(10);
    act(() => vi.advanceTimersByTime(10_000));
    expect(result.current).toBe('soon');
    act(() => vi.advanceTimersByTime(15_000));
    expect(result.current).toBe('late');
  });

  it('says nothing and runs no timer without a start', () => {
    const { result } = renderHook(() => useWaitStage(null, 20));
    expect(result.current).toBeNull();
    expect(vi.getTimerCount()).toBe(0);
  });
});
