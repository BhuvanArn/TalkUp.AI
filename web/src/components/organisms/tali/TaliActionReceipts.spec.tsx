import { useMediaQuery } from '@/hooks/ui/useMediaQuery';
import { changeLanguage } from '@/i18n';
import { getEventById, getEvents } from '@/services/agenda/http';
import axiosInstance from '@/services/axiosInstance';
import { TALI_KEYS } from '@/services/tali/hooks';
import type { TaliAction, TaliConversation } from '@/services/tali/types';
import { useCalendarStore } from '@/stores/useCalendarStore';
import useTaliChangesStore from '@/stores/useTaliChangesStore';
import useTaliStore from '@/stores/useTaliStore';
import {
  QueryClient,
  QueryClientProvider,
  useQuery,
} from '@tanstack/react-query';
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { AxiosError, AxiosHeaders } from 'axios';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { TaliActionReceipts } from './TaliActionReceipts';

const navigate = vi.fn();
vi.mock('@tanstack/react-router', async (importActual) => ({
  ...(await importActual<typeof import('@tanstack/react-router')>()),
  useRouter: () => ({ navigate }),
}));

vi.mock('@/services/axiosInstance', () => ({
  default: { post: vi.fn(), get: vi.fn(() => Promise.resolve({ data: [] })) },
  refreshSession: vi.fn(),
}));

vi.mock('@/services/agenda/http', async (importActual) => ({
  ...(await importActual<typeof import('@/services/agenda/http')>()),
  getEventById: vi.fn(),
  getEvents: vi.fn(),
}));

vi.mock('@/hooks/ui/useMediaQuery', () => ({
  useMediaQuery: vi.fn(() => true),
}));

const post = vi.mocked(axiosInstance.post);

// Today is Saturday 19 December 2026, 14:00 here; Tali answered at 13:32.
const NOW = new Date(2026, 11, 19, 14, 0);
const at = (...parts: number[]) =>
  new Date(
    ...(parts as [number, number, number, number, number]),
  ).toISOString();
const TOMORROW = at(2026, 11, 20, 14, 32);

const action = (over: Partial<TaliAction> = {}): TaliAction => ({
  actionId: 'x1',
  messageId: 'm1',
  type: 'application.rename',
  status: 'done',
  target: { kind: 'application', id: 'a1' },
  labelParams: { from: 'Qonto', to: 'Qonto · Backend Go' },
  createdAt: at(2026, 11, 19, 13, 32),
  expiresAt: TOMORROW,
  ...over,
});

const day = (over: Partial<TaliAction> = {}) =>
  action({
    actionId: 'x2',
    type: 'application.set_interview_day',
    labelParams: { name: 'Qonto · Backend Go', day: '2027-01-12' },
    ...over,
  });

const event = (over: Partial<TaliAction> = {}) =>
  action({
    actionId: 'x3',
    type: 'agenda.create_event',
    status: 'pending',
    target: null,
    labelParams: {
      title: 'Qonto interview',
      start: at(2027, 0, 12, 14, 0),
      end: at(2027, 0, 12, 15, 0),
      allDay: false,
    },
    ...over,
  });

const conversationOf = (actions: TaliAction[]): TaliConversation => ({
  conversationId: 'c1',
  title: 'Rename',
  lastActivityAt: NOW.toISOString(),
  messages: [
    {
      messageId: 'm1',
      role: 'assistant',
      content: 'Done for the application.',
      status: 'complete',
      createdAt: NOW.toISOString(),
      actions,
    },
  ],
});

// The receipts read the cache, as the panel does: a Confirm or an Undo shows
// through it.
const Receipts = () => {
  const { data } = useQuery<TaliConversation>({
    queryKey: TALI_KEYS.conversation('c1'),
    queryFn: () => Promise.reject(new Error('not fetched')),
    staleTime: Infinity,
  });
  return (
    <TaliActionReceipts
      actions={data?.messages[0].actions ?? []}
      conversationId="c1"
    />
  );
};

const show = (actions: TaliAction[]) => {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  client.setQueryData(TALI_KEYS.conversation('c1'), conversationOf(actions));
  render(
    <QueryClientProvider client={client}>
      <Receipts />
    </QueryClientProvider>,
  );
  return client;
};

const refused = (status: number, code: string) =>
  new AxiosError('refused', String(status), undefined, undefined, {
    status,
    statusText: '',
    headers: {},
    config: { headers: new AxiosHeaders() },
    data: { statusCode: status, code, message: 'refused' },
  });

const cards = () =>
  within(screen.getByRole('list', { name: 'What Tali changed' })).getAllByRole(
    'listitem',
  );

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
  navigate.mockReset();
  post.mockReset();
  vi.mocked(useMediaQuery).mockReturnValue(true);
  useTaliChangesStore.setState({
    live: {},
    pinned: null,
    notesRevision: 0,
    actionErrors: {},
  });
  useTaliStore.setState({ isOpen: true, conversationId: 'c1' });
  useCalendarStore.getState().closeModal();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('TaliActionReceipts', () => {
  it('shows a done change in green words, with View and Undo', () => {
    show([action()]);
    expect(screen.getByText('Application renamed').closest('p')).toHaveClass(
      'text-success',
    );
    expect(
      screen.getByText('“Qonto” → “Qonto · Backend Go”'),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Undo renaming the application' }),
    ).toHaveTextContent('Undo');
    expect(
      screen.getByRole('button', {
        name: 'View the Qonto · Backend Go application',
      }),
    ).toHaveTextContent('View');
  });

  it('names the application by its old name once the rename is undone', () => {
    show([action({ status: 'undone', expiresAt: null })]);
    expect(
      screen.getByRole('button', { name: 'View the Qonto application' }),
    ).toBeInTheDocument();
  });

  it('gives one card per object, each change with its own Undo', () => {
    show([action(), event(), day()]);
    const [app, agenda] = cards();
    expect(cards()).toHaveLength(2);
    expect(within(app).getByText('Application renamed')).toBeInTheDocument();
    expect(within(app).getByText('Interview date set')).toBeInTheDocument();
    expect(
      within(app).getByText('Qonto · Backend Go: Tuesday, January 12, 2027'),
    ).toBeInTheDocument();
    expect(within(app).getAllByRole('button', { name: /^Undo/ })).toHaveLength(
      2,
    );
    expect(within(app).getAllByRole('button', { name: /^View/ })).toHaveLength(
      1,
    );
    expect(within(agenda).getByText('Add to your agenda?')).toBeInTheDocument();
    // A creation not made yet has nothing to show.
    expect(within(agenda).queryByRole('button', { name: /^View/ })).toBeNull();
  });

  it('says until when a pending change waits, and offers Confirm, Edit and Cancel', () => {
    show([event()]);
    expect(
      screen.getByText('Pending until tomorrow 2:32 PM.'),
    ).toBeInTheDocument();
    expect(
      screen.getByText('Qonto interview, Tue, Jan 12, 2027, 2:00 PM – 3:00 PM'),
    ).toBeInTheDocument();
    // Described by the detail: two proposals are told apart.
    expect(
      screen.getByRole('button', {
        name: 'Confirm adding to your agenda',
        description: 'Qonto interview, Tue, Jan 12, 2027, 2:00 PM – 3:00 PM',
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Edit the event before adding it' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Cancel adding to your agenda' }),
    ).toBeInTheDocument();
  });

  it('says today when the 24 hours end today', () => {
    show([event({ expiresAt: at(2026, 11, 19, 23, 5) })]);
    expect(
      screen.getByText('Pending until today 11:05 PM.'),
    ).toBeInTheDocument();
  });

  it('holds any change for Confirm, without Edit outside the agenda', () => {
    show([action({ status: 'pending' })]);
    expect(screen.getByText('Rename the application?')).toBeInTheDocument();
    expect(
      screen.getByText('Pending until tomorrow 2:32 PM.'),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Confirm renaming the application' }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Edit/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /^Undo/ })).toBeNull();
  });

  it('confirms: the receipt turns done and the agenda is read again', async () => {
    const fetchEvents = vi.fn(async () => {});
    useCalendarStore.setState({ fetchEvents });
    post.mockResolvedValueOnce({
      data: event({
        status: 'done',
        target: { kind: 'agenda_event', id: 'e1' },
      }),
    });
    show([event()]);
    fireEvent.click(
      screen.getByRole('button', { name: 'Confirm adding to your agenda' }),
    );
    expect(await screen.findByText('Added to your agenda')).toBeInTheDocument();
    expect(post).toHaveBeenCalledWith(
      expect.stringMatching(/\/tali\/actions\/x3\/confirm$/),
    );
    expect(fetchEvents).toHaveBeenCalled();
    // Now it exists: View, and Undo for 24 hours.
    expect(
      screen.getByRole('button', { name: 'View the event in your agenda' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Undo adding to your agenda' }),
    ).toBeInTheDocument();
    await waitFor(() =>
      expect(
        screen.getByText('Added to your agenda').closest('p'),
      ).toHaveFocus(),
    );
  });

  it('cancels: nothing changes, and it says so', async () => {
    post.mockResolvedValueOnce({
      data: action({ status: 'cancelled', expiresAt: null }),
    });
    show([action({ status: 'pending' })]);
    fireEvent.click(
      screen.getByRole('button', { name: 'Cancel renaming the application' }),
    );
    expect(await screen.findByText('Not renamed')).toBeInTheDocument();
    expect(post).toHaveBeenCalledWith(
      expect.stringMatching(/\/tali\/actions\/x1\/cancel$/),
    );
    expect(
      screen.getByText('You cancelled; nothing changed.'),
    ).toBeInTheDocument();
    // The application exists: View stays, the decision's buttons go.
    expect(
      screen.queryByRole('button', { name: /^(Confirm|Cancel|Undo)/ }),
    ).toBeNull();
  });

  it('undoes: the receipt says undone, with no button left', async () => {
    post.mockResolvedValueOnce({
      data: action({ status: 'undone', expiresAt: null }),
    });
    show([action()]);
    fireEvent.click(
      screen.getByRole('button', { name: 'Undo renaming the application' }),
    );
    expect(await screen.findByText('Rename undone')).toBeInTheDocument();
    expect(post).toHaveBeenCalledWith(
      expect.stringMatching(/\/tali\/actions\/x1\/undo$/),
    );
    expect(screen.queryByRole('button', { name: /^Undo/ })).toBeNull();
  });

  it.each([
    [
      'cancelled',
      'Not added to your agenda',
      'You cancelled; nothing changed.',
    ],
    [
      'expired',
      'Suggestion expired',
      'Nothing was done. Ask Tali again if you still need it.',
    ],
    ['failed', 'Couldn’t add it to your agenda', 'Nothing was changed.'],
  ] as const)(
    'shows a %s change in words, without buttons',
    (status, title, meta) => {
      show([event({ status, expiresAt: null })]);
      expect(screen.getByText(title)).toBeInTheDocument();
      expect(screen.getByText(meta)).toBeInTheDocument();
      // No retry for a failed change: the server has none.
      expect(screen.queryByRole('button')).toBeNull();
    },
  );

  it('drops Undo once its 24 hours are over', () => {
    show([action({ expiresAt: at(2026, 11, 19, 13, 0) })]);
    expect(
      screen.getByText('The 24-hour undo window has passed.'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Undo/ })).toBeNull();
  });

  it('keeps a change the user edited since, and says why it cannot be undone', async () => {
    post.mockRejectedValueOnce(refused(409, 'tali.action_stale'));
    show([action()]);
    fireEvent.click(
      screen.getByRole('button', { name: 'Undo renaming the application' }),
    );
    expect(
      await screen.findByText(
        'Changed since: undoing would erase your change.',
      ),
    ).toBeInTheDocument();
    expect(screen.getByText('Application renamed')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Undo/ })).toBeNull();
    await waitFor(() =>
      expect(
        screen.getByText('Application renamed').closest('p'),
      ).toHaveFocus(),
    );
  });

  it('turns a pending change expired when the server says so', async () => {
    post.mockRejectedValueOnce(refused(410, 'tali.action_expired'));
    show([event()]);
    fireEvent.click(
      screen.getByRole('button', { name: 'Confirm adding to your agenda' }),
    );
    expect(await screen.findByText('Suggestion expired')).toBeInTheDocument();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it.each([
    [
      'tali.action_conflict',
      409,
      'This change was already handled, maybe in another tab.',
    ],
    ['tali.action_not_found', 404, 'This change no longer exists.'],
    [
      'tali.unavailable',
      503,
      'Tali’s changes are not available right now. Try again in a few minutes.',
    ],
    ['other', 500, 'That didn’t work. Try again.'],
  ])('says why a Confirm was refused (%s)', async (code, status, text) => {
    post.mockRejectedValueOnce(refused(status, code));
    show([event()]);
    fireEvent.click(
      screen.getByRole('button', { name: 'Confirm adding to your agenda' }),
    );
    expect(await screen.findByRole('alert')).toHaveTextContent(text);
  });

  it('keeps why a change was refused when its receipts mount anew', async () => {
    // A refusal reloads the conversation: a streamed answer then takes its
    // server id, and its receipts are mounted again.
    post.mockRejectedValueOnce(refused(409, 'tali.action_conflict'));
    const client = show([event()]);
    fireEvent.click(
      screen.getByRole('button', { name: 'Confirm adding to your agenda' }),
    );
    await screen.findByRole('alert');

    cleanup();
    render(
      <QueryClientProvider client={client}>
        <Receipts />
      </QueryClientProvider>,
    );

    expect(screen.getByRole('alert')).toHaveTextContent(
      'This change was already handled, maybe in another tab.',
    );
  });

  it('opens the agenda form on Edit, and cancels the proposal once saved', async () => {
    post.mockResolvedValueOnce({
      data: event({ status: 'cancelled', expiresAt: null }),
    });
    show([event()]);
    fireEvent.click(
      screen.getByRole('button', { name: 'Edit the event before adding it' }),
    );
    const modal = useCalendarStore.getState();
    expect(modal.isModalOpen).toBe(true);
    expect(modal.modalTali?.title).toBe('Qonto interview');
    expect(modal.modalInitialDate).toEqual(new Date(2027, 0, 12, 14, 0));
    expect(modal.modalInitialEndDate).toEqual(new Date(2027, 0, 12, 15, 0));
    // Closed without saving: nothing is sent.
    expect(post).not.toHaveBeenCalled();
    act(() => modal.modalTali?.onSaved(true));
    expect(
      await screen.findByText('Saved with your changes'),
    ).toBeInTheDocument();
    expect(post).toHaveBeenCalledWith(
      expect.stringMatching(/\/tali\/actions\/x3\/cancel$/),
    );
  });

  it('says so when the edited event could not be saved', async () => {
    show([event()]);
    fireEvent.click(
      screen.getByRole('button', { name: 'Edit the event before adding it' }),
    );
    act(() => useCalendarStore.getState().modalTali?.onSaved(false));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'The event couldn’t be saved. Nothing changed.',
    );
    expect(post).not.toHaveBeenCalled();
  });

  it('keeps Confirm away from Save until the proposal is withdrawn', async () => {
    show([event()]);
    fireEvent.click(
      screen.getByRole('button', { name: 'Edit the event before adding it' }),
    );
    const tali = useCalendarStore.getState().modalTali!;
    // Save pressed: the event is on its way to the agenda.
    act(() => tali.onSaving?.());
    fireEvent.click(
      screen.getByRole('button', { name: 'Confirm adding to your agenda' }),
    );
    expect(post).not.toHaveBeenCalled();
  });

  it('withdraws Confirm when the proposal cannot be cancelled after a save, and answers one save once', async () => {
    post.mockRejectedValueOnce(refused(503, 'tali.unavailable'));
    show([event()]);
    fireEvent.click(
      screen.getByRole('button', { name: 'Edit the event before adding it' }),
    );
    const tali = useCalendarStore.getState().modalTali!;
    act(() => tali.onSaving?.());
    await act(async () => tali.onSaved(true));
    await act(async () => tali.onSaved(true));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Your event is saved, but Tali’s proposal couldn’t be withdrawn.',
    );
    expect(
      screen.queryByRole('button', { name: 'Confirm adding to your agenda' }),
    ).toBeNull();
    expect(post).toHaveBeenCalledTimes(1);
  });

  it('edits a move on the event itself, at the proposed time', async () => {
    vi.mocked(getEventById).mockResolvedValueOnce({
      event_id: 'e1',
      title: 'Alan check-in',
      start_at: at(2027, 0, 14, 13, 0),
      end_at: at(2027, 0, 14, 13, 45),
      user_id: 'u1',
      created_at: NOW.toISOString(),
      updated_at: NOW.toISOString(),
    });
    show([
      event({
        type: 'agenda.move_event',
        target: { kind: 'agenda_event', id: 'e1' },
        labelParams: {
          title: 'Alan check-in',
          fromStart: at(2027, 0, 14, 13, 0),
          start: at(2027, 0, 15, 14, 0),
          end: at(2027, 0, 15, 14, 45),
          allDay: false,
        },
      }),
    ]);
    expect(
      screen.getByText(
        'Alan check-in: Thu, Jan 14, 2027, 1:00 PM → Fri, Jan 15, 2027, 2:00 PM – 2:45 PM',
      ),
    ).toBeInTheDocument();
    fireEvent.click(
      screen.getByRole('button', { name: 'Edit the event before moving it' }),
    );
    await waitFor(() =>
      expect(useCalendarStore.getState().modalEventToEdit?.id).toBe('e1'),
    );
    expect(useCalendarStore.getState().modalEventToEdit?.start).toEqual(
      new Date(2027, 0, 15, 14, 0),
    );
  });

  it('shows the object beside Tali on a desktop', () => {
    show([action()]);
    fireEvent.click(
      screen.getByRole('button', {
        name: 'View the Qonto · Backend Go application',
      }),
    );
    expect(navigate).toHaveBeenCalledWith({ to: '/applications/a1/roadmap' });
    expect(useTaliStore.getState().isOpen).toBe(true);
    expect(useTaliChangesStore.getState().pinned).toBeNull();
  });

  it('goes to the event itself, not only to its week', () => {
    vi.mocked(getEvents).mockResolvedValue([]);
    show([
      event({ status: 'done', target: { kind: 'agenda_event', id: 'e1' } }),
    ]);
    fireEvent.click(
      screen.getByRole('button', { name: 'View the event in your agenda' }),
    );
    expect(navigate).toHaveBeenCalledWith({ to: '/agenda' });
    expect(useCalendarStore.getState()).toMatchObject({
      revealedId: 'e1',
      currentDate: new Date(2027, 0, 12, 14),
    });
  });

  it('closes Tali on a phone and keeps the object bordered', () => {
    vi.mocked(useMediaQuery).mockReturnValue(false);
    show([action()]);
    fireEvent.click(
      screen.getByRole('button', {
        name: 'View the Qonto · Backend Go application',
      }),
    );
    expect(useTaliStore.getState().isOpen).toBe(false);
    expect(useTaliChangesStore.getState().pinned).toEqual({
      key: 'application:a1',
      change: 'changed',
      conversationId: 'c1',
      path: '/applications/a1/roadmap',
    });
    expect(navigate).toHaveBeenCalledWith({ to: '/applications/a1/roadmap' });
  });

  it('reads the notes again after a note change', async () => {
    post.mockResolvedValueOnce({
      data: action({
        type: 'note.append',
        status: 'undone',
        target: { kind: 'note', id: 'n1' },
        labelParams: { title: 'Prepare Qonto' },
      }),
    });
    show([
      action({
        type: 'note.append',
        target: { kind: 'note', id: 'n1' },
        labelParams: { title: 'Prepare Qonto' },
      }),
    ]);
    fireEvent.click(
      screen.getByRole('button', { name: 'Undo the text added to the note' }),
    );
    expect(await screen.findByText('Addition undone')).toBeInTheDocument();
    expect(useTaliChangesStore.getState().notesRevision).toBe(1);
  });

  describe('in French', () => {
    afterEach(async () => {
      await changeLanguage('en');
    });

    it('says « En attente jusqu’à demain 14:32. »', async () => {
      await changeLanguage('fr');
      show([action({ status: 'pending' })]);
      expect(
        screen.getByText('En attente jusqu’à demain 14:32.'),
      ).toBeInTheDocument();
      expect(
        screen.getByRole('button', {
          name: 'Refuser le renommage de la candidature',
        }),
      ).toHaveTextContent('Annuler');
    });
  });
});
