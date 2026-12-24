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
  const created = Date.parse('2026-12-24T10:00:00.000Z');
  const since = (openedAt: number) =>
    pathWritingSince('2026-12-24T10:00:00.000Z', openedAt);

  it('counts from the creation, so a reload does not start again', () => {
    expect(since(created + 25_000)).toBe(created);
  });

  it('counts from the opening when the creation is too old', () => {
    expect(since(created + 180_000)).toBe(created + 180_000);
  });

  it('counts from the opening when the clock is behind or the date unreadable', () => {
    expect(since(created - 5_000)).toBe(created - 5_000);
    expect(pathWritingSince('', 1_000)).toBe(1_000);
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
