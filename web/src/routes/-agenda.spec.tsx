import { changeLanguage } from '@/i18n';
import { useApplications } from '@/services/applications/hooks';
import { useCalendarStore } from '@/stores/useCalendarStore';
import { act, fireEvent, render, screen } from '@testing-library/react';
import i18next from 'i18next';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { Agenda, Route } from './agenda';

vi.mock('@tanstack/react-router', () => ({
  createFileRoute: () => (options: object) => ({ options }),
}));

vi.mock('@/utils/auth.guards', () => ({
  createAuthGuard: vi.fn(() => () => Promise.resolve()),
}));

vi.mock('@/stores/useCalendarStore', () => ({
  useCalendarStore: Object.assign(vi.fn(), { setState: vi.fn() }),
}));

vi.mock('@/services/applications/hooks', () => ({
  useApplications: vi.fn(() => ({ data: [], isError: false })),
}));

vi.mock('@/components/molecules/calendar-control-bar', () => ({
  default: () => null,
}));
vi.mock('@/components/molecules/mini-calendar', () => ({
  default: () => null,
}));
vi.mock('@/components/molecules/next-event-card', () => ({
  default: () => null,
}));
vi.mock('@/components/organisms/calendar-container', () => ({
  default: () => null,
}));

vi.mock('@/components/molecules/agenda-feed-card', () => ({
  default: ({ onOpen }: { onOpen: () => void }) => (
    <button type="button" onClick={onOpen}>
      feed card
    </button>
  ),
}));
vi.mock('@/components/organisms/agenda-share-dialog', () => ({
  default: ({ onClose }: { onClose: () => void }) => (
    <button type="button" onClick={onClose}>
      close dialog
    </button>
  ),
}));

describe('Agenda', () => {
  afterEach(async () => {
    await act(() => i18next.changeLanguage('en'));
    localStorage.clear();
  });

  it('shows the store error in the active language, following a switch', async () => {
    vi.mocked(useCalendarStore).mockReturnValue({
      fetchEvents: vi.fn(),
      isLoading: false,
      error: 'agenda.errors.fetch',
    });

    const scrollIntoView = vi.spyOn(Element.prototype, 'scrollIntoView');
    render(<Agenda />);
    expect(screen.getByText('Failed to fetch events')).toBeInTheDocument();
    // A phone may be far down the list.
    expect(scrollIntoView).toHaveBeenCalledTimes(1);

    await act(() => changeLanguage('fr'));

    expect(
      screen.getByText('Impossible de récupérer les événements'),
    ).toBeInTheDocument();
    expect(
      screen.queryByText('Failed to fetch events'),
    ).not.toBeInTheDocument();
  });

  it('tells the store when it is on screen, and drops the mark on leaving', () => {
    const { onEnter, onLeave } = Route.options as unknown as Record<
      'onEnter' | 'onLeave',
      () => void
    >;
    onEnter();
    expect(useCalendarStore.setState).toHaveBeenLastCalledWith({
      isOnScreen: true,
    });
    onLeave();
    expect(useCalendarStore.setState).toHaveBeenLastCalledWith({
      isOnScreen: false,
      revealedId: null,
    });
  });

  it.each([
    ['says so when the interviews are missing', undefined, 1],
    ['keeps quiet when it still has the ones read before', [], 0],
  ])('%s', (_, data, alerts) => {
    vi.mocked(useCalendarStore).mockReturnValue({
      fetchEvents: vi.fn(),
      error: null,
    });
    vi.mocked(useApplications).mockReturnValueOnce({
      data,
      isError: true,
    } as never);
    render(<Agenda />);

    expect(
      screen.queryAllByText('Failed to load your interviews'),
    ).toHaveLength(alerts);
  });

  it.each(['Add to my calendar', 'feed card'])(
    'opens the calendar link dialog from "%s"',
    (name) => {
      vi.mocked(useCalendarStore).mockReturnValue({
        fetchEvents: vi.fn(),
        isLoading: false,
        error: null,
      });
      render(<Agenda />);
      expect(screen.queryByText('close dialog')).not.toBeInTheDocument();

      fireEvent.click(screen.getByRole('button', { name }));
      fireEvent.click(screen.getByText('close dialog'));

      expect(screen.queryByText('close dialog')).not.toBeInTheDocument();
    },
  );
});
