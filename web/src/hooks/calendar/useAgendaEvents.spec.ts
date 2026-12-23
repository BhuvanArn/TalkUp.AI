import { useApplications } from '@/services/applications/hooks';
import { useCalendarStore } from '@/stores/useCalendarStore';
import { renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { useAgendaEvents, useIsAgendaKnown } from './useAgendaEvents';

vi.mock('@/services/applications/hooks', () => ({ useApplications: vi.fn() }));

describe('useIsAgendaKnown', () => {
  it.each([
    [true, [], true],
    [true, undefined, false],
    [false, [], false],
  ])('events read: %s, applications: %s, known: %s', (hasLoaded, data, is) => {
    useCalendarStore.setState({ hasLoaded });
    vi.mocked(useApplications).mockReturnValue({ data } as never);

    expect(renderHook(() => useIsAgendaKnown()).result.current).toBe(is);
  });
});

describe('useAgendaEvents', () => {
  afterEach(() => useCalendarStore.setState({ events: [] }));

  it('puts the interviews with the events, which do not wait for them', () => {
    useCalendarStore.setState({ events: [{ id: 'e1' } as never] });
    vi.mocked(useApplications).mockReturnValue({ data: undefined } as never);
    const { result, rerender } = renderHook(() => useAgendaEvents());
    expect(result.current.map((e) => e.id)).toEqual(['e1']);

    vi.mocked(useApplications).mockReturnValue({
      data: ['Qonto', null].map((companyName, i) => ({
        applicationId: `a${i}`,
        companyName,
        interviewAt: '2027-01-12T12:00:00Z',
        status: 'interview',
      })),
    } as never);
    rerender();
    expect(result.current.map((e) => e.title)).toEqual([
      'Interview · Qonto',
      'Interview',
      undefined,
    ]);
  });
});
