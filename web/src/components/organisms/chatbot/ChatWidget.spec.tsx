import { AskTali } from '@/components/organisms/sidebar/AskTali';
import { useChatContext } from '@/hooks/ui/useChatContext';
import { changeLanguage } from '@/i18n';
import { useApplications } from '@/services/applications/hooks';
import type { Application } from '@/services/applications/types';
import {
  createTaliConversation,
  deleteTaliConversation,
  deleteTaliHistory,
  getTaliConversation,
  listTaliContextSources,
  listTaliConversations,
} from '@/services/tali/http';
import { TaliHttpError, streamTali } from '@/services/tali/stream';
import type {
  TaliContextSource,
  TaliMessage,
  TaliStreamEvent,
} from '@/services/tali/types';
import useTaliChangesStore from '@/stores/useTaliChangesStore';
import useTaliStore from '@/stores/useTaliStore';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  act,
  fireEvent,
  render as rtlRender,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import i18next from 'i18next';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ChatWidget as Panel } from './ChatWidget';

// The panel opens from "Ask Tali" in the nav (G1): render both, as the app does.
const ChatWidget = () => (
  <>
    <AskTali />
    <Panel />
  </>
);

// Each test gets its own cache: the conversation lives in TanStack Query.
// A wrapper, so that `rerender` (a move to another page) keeps it.
const render = (ui: React.ReactElement) => {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return rtlRender(ui, {
    wrapper: ({ children }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    ),
  });
};

vi.mock('@/services/tali/http', () => ({
  createTaliConversation: vi.fn(),
  getTaliConversation: vi.fn(),
  listTaliConversations: vi.fn(),
  listTaliContextSources: vi.fn(),
  deleteTaliConversation: vi.fn(),
  deleteTaliHistory: vi.fn(),
}));

vi.mock('@/services/tali/stream', async (importActual) => ({
  ...(await importActual<typeof import('@/services/tali/stream')>()),
  streamTali: vi.fn(),
}));

// No router here: a link renders as a plain anchor, as in the auth forms, and
// a click stays on the page, as the router's own link does. The page is the
// applications list.
vi.mock('@tanstack/react-router', async (importActual) => ({
  ...(await importActual<typeof import('@tanstack/react-router')>()),
  useRouterState: ({
    select,
  }: {
    select: (s: { location: { pathname: string } }) => unknown;
  }) => select({ location: { pathname: '/applications' } }),
  Link: ({
    children,
    to,
    onClick,
    ...rest
  }: {
    children: React.ReactNode;
    to: string;
    onClick?: React.MouseEventHandler<HTMLAnchorElement>;
  }) => (
    <a
      href={to}
      {...rest}
      onClick={(e) => {
        onClick?.(e);
        e.preventDefault();
      }}
    >
      {children}
    </a>
  ),
}));

// The widget derives page context from the router; stub the hook so it can
// render outside a RouterProvider and so we can assert what it forwards.
vi.mock('@/hooks/ui/useChatContext', () => ({
  useChatContext: vi.fn(() => undefined),
}));

// Welcome suggestions come from the user's applications.
vi.mock('@/services/applications/hooks', () => ({
  APPLICATIONS_QUERY_KEY: ['applications'],
  useApplications: vi.fn(() => ({ data: [] })),
}));

const mockedCreate = vi.mocked(createTaliConversation);
const mockedStream = vi.mocked(streamTali);
const mockedList = vi.mocked(listTaliConversations);
const mockedGet = vi.mocked(getTaliConversation);
const mockedSources = vi.mocked(listTaliContextSources);

/** A whole answer: start, the text in two deltas, end. */
const answer = (text: string): TaliStreamEvent[] => [
  {
    type: 'message.start',
    data: { userMessageId: 'u1', assistantMessageId: 'm1' },
  },
  { type: 'text.delta', data: { text: text.slice(0, 3) } },
  { type: 'text.delta', data: { text: text.slice(3) } },
  { type: 'message.end', data: { status: 'complete' } },
];

const streamOf = (events: TaliStreamEvent[]) =>
  async function* () {
    for (const event of events) yield event;
  };

/** Streams these events for the next request. */
const replyWith = (events: TaliStreamEvent[]) =>
  mockedStream.mockImplementationOnce(streamOf(events));

/** The body sent with the n-th request to Tali. */
const sentBody = (n = 0) => mockedStream.mock.calls[n][0].body;
const mockedUseChatContext = vi.mocked(useChatContext);
const mockedUseApplications = vi.mocked(useApplications);

const qonto = {
  applicationId: 'a1',
  companyName: 'Qonto',
  customName: null,
  jobTitle: 'Backend engineer (Go)',
  status: 'interview',
  offerUrl: null,
  offerDetails: null,
  cvDetails: null,
  appliedAt: '2026-11-20T09:00:00Z',
  interviewAt: new Date(Date.now() + 2 * 24 * 3600 * 1000).toISOString(),
  updatedAt: '2026-11-20T09:00:00Z',
  matchScore: 72,
  matchScoreStatus: 'ready',
} satisfies Application;

const withApplications = (apps: Application[]) =>
  mockedUseApplications.mockReturnValue({
    data: apps,
  } as unknown as ReturnType<typeof useApplications>);

describe('ChatWidget', () => {
  beforeEach(() => {
    mockedList.mockResolvedValue({ items: [], nextCursor: null });
    mockedSources.mockResolvedValue({ items: [], nextCursor: null });
    mockedCreate.mockResolvedValue({
      conversationId: 'c1',
      createdAt: '2026-12-10T10:00:00.000Z',
    });
  });

  afterEach(() => {
    // A test that pinned the clock gets it back even when it fails.
    vi.useRealTimers();
    vi.clearAllMocks();
    // clearAllMocks resets call history but not implementations set via
    // mockReturnValue — restore the default so a context test doesn't leak.
    mockedUseChatContext.mockReturnValue(undefined);
    withApplications([]);
    act(() =>
      useTaliStore.setState({ isOpen: false, conversationId: null, draft: '' }),
    );
  });

  const openChat = () => {
    fireEvent.click(screen.getByRole('button', { name: 'Ask Tali' }));
  };
  // The panel stays mounted while closed: `inert` takes it out of reach.
  const panel = () => screen.getByRole('complementary', { hidden: true });

  it('starts closed, and Ask Tali controls the panel', () => {
    render(<ChatWidget />);
    const ask = screen.getByRole('button', { name: 'Ask Tali' });
    expect(ask).toHaveAttribute('aria-expanded', 'false');
    expect(ask).toHaveAttribute('aria-controls', panel().id);
    expect(panel()).toHaveAttribute('inert');
  });

  it('closes once unmounted, so the shell drops its column', () => {
    const { unmount } = render(<ChatWidget />);
    openChat();
    unmount();
    expect(useTaliStore.getState()).toMatchObject({ isOpen: false });
  });

  it('Ask Tali is type="button" so it never submits a surrounding form', () => {
    const onSubmit = vi.fn((e: React.FormEvent) => e.preventDefault());
    render(
      <form onSubmit={onSubmit}>
        <ChatWidget />
      </form>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Ask Tali' }));
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('opens the chat panel and moves focus to the input', () => {
    render(<ChatWidget />);
    openChat();

    expect(panel()).not.toHaveAttribute('inert');
    expect(screen.getByRole('button', { name: 'Ask Tali' })).toHaveAttribute(
      'aria-expanded',
      'true',
    );
    const input = screen.getByLabelText('Chat message input');
    expect(input).toHaveFocus();
    expect(input).toHaveAttribute('aria-label', 'Chat message input');
    expect(input).toHaveAttribute('name', 'message');
  });

  it('closes on Escape from inside and returns focus to Ask Tali', () => {
    render(<ChatWidget />);
    openChat();

    fireEvent.keyDown(screen.getByLabelText('Chat message input'), {
      key: 'Escape',
    });

    expect(panel()).toHaveAttribute('inert');
    expect(screen.getByRole('button', { name: 'Ask Tali' })).toHaveFocus();
  });

  it('leaves Escape on the page to the page', () => {
    render(<ChatWidget />);
    openChat();
    fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(panel()).not.toHaveAttribute('inert');
  });

  it('brings back with the arrow up what the person sent, not what Tali said', async () => {
    replyWith(answer('Here is my answer.'));
    render(<ChatWidget />);
    openChat();
    const input = screen.getByLabelText('Chat message input');
    fireEvent.change(input, { target: { value: 'My question' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    await screen.findByText('Here is my answer.');
    expect(input).toHaveValue('');

    fireEvent.keyDown(input, { key: 'ArrowUp' });
    expect(input).toHaveValue('My question');
    fireEvent.keyDown(input, { key: 'ArrowUp' });
    expect(input).toHaveValue('My question');
  });

  it('closes from its own close button and keeps the conversation', async () => {
    replyWith(answer('Kept.'));
    render(<ChatWidget />);
    openChat();
    fireEvent.change(screen.getByLabelText('Chat message input'), {
      target: { value: 'hi' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Send message' }));
    await waitFor(() => expect(screen.getByText('Kept.')).toBeInTheDocument());

    fireEvent.click(screen.getByRole('button', { name: 'Hide Tali' }));
    expect(panel()).toHaveAttribute('inert');
    expect(screen.getByRole('button', { name: 'Ask Tali' })).toHaveFocus();
    openChat();
    expect(screen.getByText('Kept.')).toBeInTheDocument();
  });

  it('welcomes with who Tali is and three generic suggestions', () => {
    render(<ChatWidget />);
    openChat();
    expect(
      screen.getByRole('heading', { name: 'Hi, I’m Tali' }),
    ).toBeInTheDocument();
    const list = screen.getByRole('list', { name: 'Suggested questions' });
    expect(list.querySelectorAll('button')).toHaveLength(3);
    expect(
      screen.getByRole('button', {
        name: 'Send: Prepare for my next interview',
      }),
    ).toBeInTheDocument();
    // No application to ground on: no chip.
    expect(
      screen.queryByRole('button', { name: /Stop using/ }),
    ).not.toBeInTheDocument();
  });

  describe('suggestions', () => {
    const suggestion = () =>
      screen.getByRole('button', {
        name: 'Send: Prepare for my next interview',
      });
    const field = () => screen.getByLabelText('Chat message input');

    it('sends a suggestion with one click, and says so to a screen reader', async () => {
      replyWith(answer('Here is a plan.'));
      render(<ChatWidget />);
      openChat();

      // The arrow is the send button's; the name says what the click does.
      expect(suggestion()).toHaveTextContent('Prepare for my next interview');
      fireEvent.click(suggestion());

      await waitFor(() =>
        expect(screen.getByText('Here is a plan.')).toBeInTheDocument(),
      );
      expect(sentBody()).toEqual({ message: 'Prepare for my next interview' });
      expect(
        within(screen.getByRole('log')).getByText(
          'Prepare for my next interview',
        ),
      ).toBeInTheDocument();
      // The field stays empty, and keeps the focus for the next question.
      expect(field()).toHaveValue('');
      expect(field()).toHaveFocus();
    });

    it('never touches a draft: the suggestion goes alone, the draft stays', async () => {
      replyWith(answer('Sure.'));
      render(<ChatWidget />);
      openChat();
      fireEvent.change(field(), { target: { value: 'And about salary' } });

      fireEvent.click(suggestion());

      await waitFor(() =>
        expect(screen.getByText('Sure.')).toBeInTheDocument(),
      );
      expect(mockedStream).toHaveBeenCalledTimes(1);
      expect(sentBody()).toEqual({ message: 'Prepare for my next interview' });
      expect(field()).toHaveValue('And about salary');
    });

    it('on a touch screen, gives the focus to the panel, not the field', async () => {
      // The field would open the phone keyboard over the answer.
      const matchMedia = vi.spyOn(window, 'matchMedia').mockImplementation(
        (query: string) =>
          ({
            matches: query === '(pointer: coarse)',
            media: query,
            addEventListener: () => {},
            removeEventListener: () => {},
          }) as unknown as MediaQueryList,
      );
      try {
        replyWith(answer('On the go.'));
        render(<ChatWidget />);
        openChat();

        fireEvent.click(suggestion());

        await waitFor(() =>
          expect(screen.getByText('On the go.')).toBeInTheDocument(),
        );
        expect(panel()).toHaveFocus();
        expect(field()).not.toHaveFocus();
        // Escape still closes Tali from there.
        fireEvent.keyDown(panel(), { key: 'Escape' });
        expect(panel()).toHaveAttribute('inert');
      } finally {
        matchMedia.mockRestore();
      }
    });

    it('sends once on a double click', async () => {
      replyWith(answer('Once.'));
      render(<ChatWidget />);
      openChat();

      const button = suggestion();
      fireEvent.click(button);
      fireEvent.click(button);

      await waitFor(() =>
        expect(screen.getByText('Once.')).toBeInTheDocument(),
      );
      expect(mockedCreate).toHaveBeenCalledTimes(1);
      expect(mockedStream).toHaveBeenCalledTimes(1);
      // The second click is not a refusal: nothing lands in the field.
      expect(field()).toHaveValue('');
    });

    it('waits while Tali answers in another conversation, and says why', async () => {
      // An answer that goes on until it is stopped.
      mockedStream.mockImplementationOnce(async function* ({ signal }) {
        yield {
          type: 'message.start',
          data: { userMessageId: 'u1', assistantMessageId: 'm1' },
        } as TaliStreamEvent;
        yield {
          type: 'text.delta',
          data: { text: 'Still' },
        } as TaliStreamEvent;
        await new Promise((_, reject) =>
          signal.addEventListener('abort', () =>
            reject(new DOMException('Aborted', 'AbortError')),
          ),
        );
      });
      render(<ChatWidget />);
      openChat();
      fireEvent.change(field(), { target: { value: 'hi' } });
      fireEvent.click(screen.getByRole('button', { name: 'Send message' }));
      await waitFor(() =>
        expect(screen.getByText('Still')).toBeInTheDocument(),
      );

      fireEvent.click(screen.getByRole('button', { name: 'New conversation' }));
      const button = suggestion();
      expect(button).toHaveAttribute('aria-disabled', 'true');
      expect(button).toHaveAccessibleDescription(
        'Tali is finishing an answer in another conversation.',
      );
      fireEvent.click(button);
      expect(mockedStream).toHaveBeenCalledTimes(1);
      expect(field()).toHaveValue('');
    });

    it('puts a refused suggestion in an empty field, to try again', async () => {
      mockedStream.mockImplementationOnce(() => {
        throw new TaliHttpError(0);
      });
      render(<ChatWidget />);
      openChat();

      fireEvent.click(suggestion());

      expect(await screen.findByRole('alert')).toHaveTextContent(
        /could not reach Tali/,
      );
      expect(field()).toHaveValue('Prepare for my next interview');
    });

    it('keeps the draft when a suggestion is refused', async () => {
      mockedStream.mockImplementationOnce(() => {
        throw new TaliHttpError(0);
      });
      render(<ChatWidget />);
      openChat();
      fireEvent.change(field(), { target: { value: 'my own question' } });

      fireEvent.click(suggestion());

      expect(await screen.findByRole('alert')).toBeInTheDocument();
      expect(field()).toHaveValue('my own question');
    });
  });

  it('puts the question back when Tali cannot be reached at all', async () => {
    // No response (offline): the stream refuses before it starts.
    mockedStream.mockImplementationOnce(() => {
      throw new TaliHttpError(0);
    });

    render(<ChatWidget />);
    openChat();

    const input = screen.getByLabelText('Chat message input');
    fireEvent.change(input, { target: { value: 'hi' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send message' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      /could not reach Tali/,
    );
    expect(input).toHaveValue('hi');
    expect(
      screen.getByRole('heading', { name: 'Hi, I’m Tali' }),
    ).toBeInTheDocument();
  });

  it('offers no Try again for an answer stopped before it started', async () => {
    mockedStream.mockImplementationOnce(() => {
      throw new DOMException('stopped', 'AbortError');
    });

    render(<ChatWidget />);
    openChat();
    fireEvent.change(screen.getByLabelText('Chat message input'), {
      target: { value: 'hi' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Send message' }));

    expect(await screen.findByText('Answer stopped.')).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Try again' }),
    ).not.toBeInTheDocument();
  });

  it('waits for the applications before showing suggestions, outside the live log', () => {
    mockedUseApplications.mockReturnValue({
      data: undefined,
      isPending: true,
    } as unknown as ReturnType<typeof useApplications>);
    render(<ChatWidget />);
    openChat();
    const list = screen.getByRole('list', { name: 'Suggested questions' });
    expect(list).toHaveAttribute('aria-busy', 'true');
    expect(list).toBeEmptyDOMElement();
    // The welcome is not part of the conversation log.
    expect(screen.getByRole('log')).not.toContainElement(list);
  });

  it('offers a roadmap summary only once the roadmap exists', () => {
    withApplications([
      { ...qonto, matchScore: null, matchScoreStatus: 'failed' },
    ]);
    render(<ChatWidget />);
    openChat();
    expect(
      screen.queryByRole('button', {
        name: 'Send: Sum up my roadmap in 3 points',
      }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole('button', {
        name: 'Send: Practise answering “Tell me about yourself”',
      }),
    ).toBeInTheDocument();
  });

  it('builds the suggestions and the grounding from the next interview', async () => {
    withApplications([qonto]);
    replyWith(answer('Start with Go.'));
    render(<ChatWidget />);
    openChat();

    expect(screen.getByText(/^For Qonto, /)).toBeInTheDocument();
    expect(screen.getByText('Application · Qonto')).toBeInTheDocument();
    fireEvent.click(
      screen.getByRole('button', {
        name: 'Send: What should I prepare for my Qonto interview?',
      }),
    );

    await waitFor(() =>
      expect(screen.getByText('Start with Go.')).toBeInTheDocument(),
    );
    expect(sentBody()).toEqual({
      message: 'What should I prepare for my Qonto interview?',
      context: [{ kind: 'application', id: 'a1' }],
    });
  });

  it("announces today's interview by its day, without a made-up time", () => {
    // A day picked in the date field is stored at its local midnight, which
    // is already behind us at 15:00: the interview is still today's. A fixed
    // clock, so the test cannot straddle midnight.
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 11, 16, 15));
    const midnight = new Date(2026, 11, 16);
    withApplications([{ ...qonto, interviewAt: midnight.toISOString() }]);
    render(<ChatWidget />);
    openChat();

    const label = screen.getByText(/^For Qonto, /);
    expect(label).not.toHaveTextContent(/\d{1,2}:\d{2}/);
    expect(screen.getByText('Application · Qonto')).toBeInTheDocument();
    vi.useRealTimers();
  });

  it('stops grounding on the application once its chip is removed', async () => {
    withApplications([qonto]);
    replyWith(answer('Sure.'));
    render(<ChatWidget />);
    openChat();

    fireEvent.click(
      screen.getByRole('button', { name: 'Stop using the Qonto application' }),
    );
    expect(screen.queryByText('Application · Qonto')).not.toBeInTheDocument();
    // The chip's button is gone: focus moves to the field, not the page.
    expect(screen.getByLabelText('Chat message input')).toHaveFocus();
    expect(
      screen.getByRole('button', {
        name: 'Send: Prepare for my next interview',
      }),
    ).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Chat message input'), {
      target: { value: 'hi' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Send message' }));
    await waitFor(() => expect(screen.getByText('Sure.')).toBeInTheDocument());
    expect(sentBody()).toEqual({ message: 'hi' });
  });

  it('drops the chip when the server cannot read its application', async () => {
    withApplications([qonto]);
    replyWith([
      { type: 'context.skipped', data: { kind: 'application', id: 'a1' } },
      ...answer('Without it.'),
    ]);
    render(<ChatWidget />);
    openChat();
    fireEvent.change(screen.getByLabelText('Chat message input'), {
      target: { value: 'hi' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Send message' }));
    await waitFor(() =>
      expect(screen.getByText('Without it.')).toBeInTheDocument(),
    );
    expect(screen.queryByText('Application · Qonto')).not.toBeInTheDocument();
  });

  describe('« Tali reads » shows each element the page sends', () => {
    const chipTexts = () =>
      within(screen.getByRole('list', { name: 'Tali reads' }))
        .getAllByRole('listitem')
        .map((li) => li.textContent);
    const send = async (text = 'hi') => {
      fireEvent.change(screen.getByLabelText('Chat message input'), {
        target: { value: text },
      });
      fireEvent.click(screen.getByRole('button', { name: 'Send message' }));
      await waitFor(() =>
        expect(screen.getByText('Sure.')).toBeInTheDocument(),
      );
    };

    it.each([
      {
        page: 'the agenda',
        context: { surface: 'agenda' as const },
        chips: ['My agenda'],
        sent: [{ kind: 'agenda' }],
      },
      {
        page: 'a note',
        context: { surface: 'notes' as const, noteId: 'n1' },
        chips: ['This note'],
        sent: [{ kind: 'note', id: 'n1' }],
      },
      {
        page: 'all the notes',
        context: { surface: 'notes' as const },
        chips: ['All my notes'],
        sent: [{ kind: 'notes' }],
      },
      {
        page: 'the notes of an application',
        context: { surface: 'notes' as const, applicationId: 'a1' },
        chips: ['Notes · Qonto'],
        sent: [{ kind: 'notes', id: 'a1' }],
      },
      {
        page: 'a simulation',
        context: { surface: 'simulation' as const, applicationId: 'a1' },
        chips: ['Simulation · Qonto', 'Application · Qonto'],
        sent: [
          { kind: 'simulation', id: 'a1' },
          { kind: 'application', id: 'a1' },
        ],
      },
      {
        page: 'an application not loaded here',
        context: { surface: 'roadmap' as const, applicationId: 'a9' },
        chips: ['Application · Untitled application'],
        sent: [{ kind: 'application', id: 'a9' }],
      },
    ])(
      'on $page, one chip per element sent',
      async ({ context, chips, sent }) => {
        withApplications([qonto]);
        mockedUseChatContext.mockReturnValue(context);
        replyWith(answer('Sure.'));
        render(<ChatWidget />);
        openChat();

        expect(chipTexts()).toEqual(chips);
        const shown = chipTexts().length;
        await send();
        expect(sentBody()?.context).toEqual(sent);
        expect(sentBody()?.context).toHaveLength(shown);
      },
    );

    it('removes a page element by its chip, the others staying', async () => {
      withApplications([qonto]);
      mockedUseChatContext.mockReturnValue({
        surface: 'simulation',
        applicationId: 'a1',
      });
      replyWith(answer('Sure.'));
      render(<ChatWidget />);
      openChat();

      fireEvent.click(
        screen.getByRole('button', {
          name: 'Stop using the Qonto application',
        }),
      );
      expect(chipTexts()).toEqual(['Simulation · Qonto']);
      expect(screen.getByLabelText('Chat message input')).toHaveFocus();
      await send();
      expect(sentBody()?.context).toEqual([{ kind: 'simulation', id: 'a1' }]);
    });

    it('drops the chip of a note the server cannot read', async () => {
      mockedUseChatContext.mockReturnValue({ surface: 'notes', noteId: 'n1' });
      replyWith([
        { type: 'context.skipped', data: { kind: 'note', id: 'n1' } },
        ...answer('Sure.'),
      ]);
      render(<ChatWidget />);
      openChat();

      expect(chipTexts()).toEqual(['This note']);
      await send();
      expect(
        screen.queryByRole('list', { name: 'Tali reads' }),
      ).not.toBeInTheDocument();
    });

    it('sends nothing once the agenda chip is removed, and brings it back on another page', async () => {
      mockedUseChatContext.mockReturnValue({ surface: 'agenda' });
      replyWith(answer('Sure.'));
      const { rerender } = render(<ChatWidget />);
      openChat();

      fireEvent.click(
        screen.getByRole('button', { name: 'Stop using my agenda' }),
      );
      expect(
        screen.queryByRole('list', { name: 'Tali reads' }),
      ).not.toBeInTheDocument();
      await send();
      expect(sentBody()).toEqual({ message: 'hi' });

      mockedUseChatContext.mockReturnValue({ surface: 'notes' });
      rerender(<ChatWidget />);
      expect(chipTexts()).toEqual(['All my notes']);
      mockedUseChatContext.mockReturnValue({ surface: 'agenda' });
      rerender(<ChatWidget />);
      expect(chipTexts()).toEqual(['My agenda']);
    });
  });

  it('smiles again at each opening', () => {
    vi.useFakeTimers();
    try {
      render(<ChatWidget />);
      const welcomeFace = () =>
        screen
          .getByRole('heading', { name: 'Hi, I’m Tali' })
          .parentElement!.querySelector('svg');
      openChat();
      act(() => vi.advanceTimersByTime(250));
      expect(welcomeFace()).toHaveAttribute('data-state', 'sourire');

      act(() => useTaliStore.getState().close());
      expect(welcomeFace()).toHaveAttribute('data-state', 'repos');
      openChat();
      expect(welcomeFace()).toHaveAttribute('data-state', 'repos');
      act(() => vi.advanceTimersByTime(250));
      expect(welcomeFace()).toHaveAttribute('data-state', 'sourire');
    } finally {
      vi.useRealTimers();
    }
  });

  it('keeps focus where the user put it when Tali closes from elsewhere', () => {
    render(
      <>
        <ChatWidget />
        <button type="button">Elsewhere</button>
      </>,
    );
    openChat();
    const elsewhere = screen.getByRole('button', { name: 'Elsewhere' });
    elsewhere.focus();
    act(() => useTaliStore.getState().close());
    expect(elsewhere).toHaveFocus();
  });

  it('winks when the pointer reaches Ask Tali', () => {
    render(<ChatWidget />);
    const fab = screen.getByRole('button', { name: 'Ask Tali' });
    expect(fab.querySelector('svg')).toHaveAttribute('data-state', 'repos');
    fireEvent.mouseEnter(fab);
    expect(fab.querySelector('svg')).toHaveAttribute('data-state', 'clin');
  });

  describe('in French', () => {
    afterEach(async () => {
      await act(() => i18next.changeLanguage('en'));
      localStorage.clear();
    });

    it('greets in French', async () => {
      await act(() => changeLanguage('fr'));
      render(<ChatWidget />);
      fireEvent.click(screen.getByRole('button', { name: 'Demander à Tali' }));

      expect(
        screen.getByRole('heading', { name: 'Bonjour, je suis Tali' }),
      ).toBeInTheDocument();
      expect(
        screen.getByRole('button', { name: 'Envoyer le message' }),
      ).toBeInTheDocument();
    });
  });

  describe('language switch', () => {
    afterEach(async () => {
      await act(() => i18next.changeLanguage('en'));
      localStorage.clear();
    });

    it('re-renders the timestamps and the error of an answer in the new language', async () => {
      replyWith([
        {
          type: 'message.start',
          data: { userMessageId: 'u1', assistantMessageId: 'm1' },
        },
        { type: 'error', data: { code: 'tali.upstream_error' } },
      ]);
      render(<ChatWidget />);
      openChat();

      fireEvent.change(screen.getByLabelText('Chat message input'), {
        target: { value: 'hi' },
      });
      fireEvent.click(screen.getByRole('button', { name: 'Send message' }));
      await waitFor(() =>
        expect(
          screen.getByText('Tali’s answer was cut off. Try again.'),
        ).toBeInTheDocument(),
      );
      expect(screen.getAllByText(/^\d{2}:\d{2}\s[AP]M$/)).toHaveLength(2);

      await act(() => changeLanguage('fr'));

      expect(
        screen.getByText('La réponse de Tali a été interrompue. Réessayez.'),
      ).toBeInTheDocument();
      expect(screen.getAllByText(/^\d{2}:\d{2}$/)).toHaveLength(2);
      expect(screen.queryByText(/[AP]M$/)).not.toBeInTheDocument();
    });
  });

  it('sends a question and renders the streamed answer as Markdown', async () => {
    replyWith(answer('Use **STAR**.'));

    render(<ChatWidget />);
    openChat();

    const input = screen.getByLabelText('Chat message input');
    fireEvent.change(input, { target: { value: 'Hello there' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send message' }));

    expect(input).toHaveValue('');
    expect(await screen.findByText('Hello there')).toBeInTheDocument();

    await waitFor(() =>
      expect(screen.getByText('STAR').tagName).toBe('STRONG'),
    );
    expect(mockedCreate).toHaveBeenCalledTimes(1);
    expect(mockedStream.mock.calls[0][0]).toMatchObject({
      conversationId: 'c1',
      action: 'messages',
      body: { message: 'Hello there' },
    });
    expect(useTaliStore.getState().conversationId).toBe('c1');
  });

  it('sends the elements of the current page', async () => {
    mockedUseChatContext.mockReturnValue({
      surface: 'roadmap',
      applicationId: 'app-1',
    });
    replyWith(answer('Prioritise K8s.'));

    render(<ChatWidget />);
    openChat();

    const input = screen.getByLabelText('Chat message input');
    fireEvent.change(input, { target: { value: 'what should I focus on?' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send message' }));

    await waitFor(() =>
      expect(screen.getByText('Prioritise K8s.')).toBeInTheDocument(),
    );
    expect(sentBody()).toEqual({
      message: 'what should I focus on?',
      context: [{ kind: 'application', id: 'app-1' }],
    });
  });

  it('keeps the same conversation for the next question', async () => {
    replyWith(answer('First reply.'));
    replyWith([
      {
        type: 'message.start',
        data: { userMessageId: 'u2', assistantMessageId: 'm2' },
      },
      { type: 'text.delta', data: { text: 'Second reply.' } },
      { type: 'message.end', data: { status: 'complete' } },
    ]);

    render(<ChatWidget />);
    openChat();

    const input = screen.getByLabelText('Chat message input');
    const send = screen.getByRole('button', { name: 'Send message' });

    fireEvent.change(input, { target: { value: 'first' } });
    fireEvent.click(send);
    await waitFor(() =>
      expect(screen.getByText('First reply.')).toBeInTheDocument(),
    );

    fireEvent.change(input, { target: { value: 'second' } });
    fireEvent.click(send);
    await waitFor(() =>
      expect(screen.getByText('Second reply.')).toBeInTheDocument(),
    );

    expect(mockedCreate).toHaveBeenCalledTimes(1);
    expect(mockedStream.mock.calls[1][0].conversationId).toBe('c1');
    expect(screen.getByText('First reply.')).toBeInTheDocument();
  });

  it('puts the question back in the field when Tali refuses it', async () => {
    mockedStream.mockImplementationOnce(() => {
      throw new TaliHttpError(429, 'tali.quota_exceeded');
    });

    render(<ChatWidget />);
    openChat();

    const input = screen.getByLabelText('Chat message input');
    fireEvent.change(input, { target: { value: 'hi' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send message' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'You have reached today’s limit with Tali. It resets tomorrow.',
    );
    expect(input).toHaveValue('hi');
    // Nothing was saved: the question is not in the conversation.
    expect(screen.getByRole('log')).not.toHaveTextContent('hi');
    // The conversation created for it is empty: back to the welcome.
    expect(useTaliStore.getState().conversationId).toBeNull();
    expect(
      screen.getByRole('heading', { name: 'Hi, I’m Tali' }),
    ).toBeInTheDocument();
  });

  it('shows the generic error when the conversation cannot be created', async () => {
    mockedCreate.mockRejectedValueOnce(new Error('network'));

    render(<ChatWidget />);
    openChat();

    fireEvent.change(screen.getByLabelText('Chat message input'), {
      target: { value: 'hi' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Send message' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      /could not reach Tali/,
    );
    expect(mockedStream).not.toHaveBeenCalled();
  });

  it('turns Send into Stop while Tali answers, and keeps what was written', async () => {
    mockedStream.mockImplementationOnce(async function* ({ signal }) {
      yield {
        type: 'message.start',
        data: { userMessageId: 'u1', assistantMessageId: 'm1' },
      } as TaliStreamEvent;
      yield {
        type: 'text.delta',
        data: { text: 'Half an' },
      } as TaliStreamEvent;
      await new Promise((_, reject) =>
        signal.addEventListener('abort', () =>
          reject(new DOMException('Aborted', 'AbortError')),
        ),
      );
    });

    render(<ChatWidget />);
    openChat();
    fireEvent.change(screen.getByLabelText('Chat message input'), {
      target: { value: 'hi' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Send message' }));

    await waitFor(() =>
      expect(screen.getByText('Half an')).toBeInTheDocument(),
    );
    const stop = screen.getByRole('button', { name: 'Stop the answer' });
    expect(stop).toBeEnabled();
    // No action under an answer still being written.
    expect(
      screen.queryByRole('button', { name: 'Copy the answer' }),
    ).not.toBeInTheDocument();

    fireEvent.click(stop);

    expect(await screen.findByText('Answer stopped.')).toBeInTheDocument();
    expect(screen.getByText('Half an')).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Send message' }),
    ).toBeInTheDocument();
  });

  it('asks again with Try again, replacing the last answer', async () => {
    replyWith(answer('First take.'));
    replyWith([
      { type: 'message.start', data: { assistantMessageId: 'm2' } },
      { type: 'text.delta', data: { text: 'Second take.' } },
      { type: 'message.end', data: { status: 'complete' } },
    ]);

    render(<ChatWidget />);
    openChat();
    fireEvent.change(screen.getByLabelText('Chat message input'), {
      target: { value: 'hi' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Send message' }));
    await waitFor(() =>
      expect(screen.getByText('First take.')).toBeInTheDocument(),
    );

    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));

    await waitFor(() =>
      expect(screen.getByText('Second take.')).toBeInTheDocument(),
    );
    expect(screen.queryByText('First take.')).not.toBeInTheDocument();
    expect(mockedStream.mock.calls[1][0]).toMatchObject({
      conversationId: 'c1',
      action: 'regenerate',
    });
    // The question stays, once.
    expect(screen.getAllByText('hi')).toHaveLength(1);
  });

  describe('changes (lot 7)', () => {
    const renamed: TaliStreamEvent = {
      type: 'action',
      data: {
        callId: 'k1',
        action: {
          actionId: 'x1',
          messageId: 'm1',
          type: 'application.rename',
          status: 'done',
          target: { kind: 'application', id: 'a1' },
          labelParams: { from: 'Qonto', to: 'Qonto · Backend Go' },
          createdAt: '2026-12-19T13:32:00.000Z',
          expiresAt: '2099-12-20T13:32:00.000Z',
        },
      },
    };

    afterEach(() => {
      useTaliChangesStore.setState({ live: {}, pinned: null });
    });

    it('shows the receipt under the answer and borders the object while Tali is open', async () => {
      replyWith([
        {
          type: 'message.start',
          data: { userMessageId: 'u1', assistantMessageId: 'm1' },
        },
        renamed,
        { type: 'text.delta', data: { text: 'Done.' } },
        { type: 'message.end', data: { status: 'complete' } },
      ]);
      render(<ChatWidget />);
      openChat();
      fireEvent.change(screen.getByLabelText('Chat message input'), {
        target: { value: 'Rename Qonto' },
      });
      fireEvent.click(screen.getByRole('button', { name: 'Send message' }));

      const receipts = await screen.findByRole('list', {
        name: 'What Tali changed',
      });
      expect(receipts).toHaveTextContent('Application renamed');
      expect(
        within(receipts).getByRole('button', {
          name: 'Undo renaming the application',
        }),
      ).toBeInTheDocument();
      expect(useTaliChangesStore.getState().live).toEqual({
        'application:a1': 'changed',
      });

      // Closing Tali takes the border away.
      fireEvent.click(screen.getByRole('button', { name: 'Hide Tali' }));
      expect(useTaliChangesStore.getState().live).toEqual({});
    });

    it('tells the user to undo the change first when Try again is refused', async () => {
      replyWith([
        {
          type: 'message.start',
          data: { userMessageId: 'u1', assistantMessageId: 'm1' },
        },
        renamed,
        { type: 'text.delta', data: { text: 'Done.' } },
        { type: 'message.end', data: { status: 'complete' } },
      ]);
      mockedStream.mockImplementationOnce(() => {
        throw new TaliHttpError(409, 'tali.has_actions');
      });
      render(<ChatWidget />);
      openChat();
      fireEvent.change(screen.getByLabelText('Chat message input'), {
        target: { value: 'Rename Qonto' },
      });
      fireEvent.click(screen.getByRole('button', { name: 'Send message' }));
      await screen.findByText('Done.');
      // The notice is brought into view, or it sits below the fold.
      const scrollIntoView = vi.spyOn(Element.prototype, 'scrollIntoView');

      fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
      const alert = await screen.findByRole('alert');
      expect(alert).toHaveTextContent(
        'This answer made a change that is still in place: undo it under the answer first, then try again.',
      );
      expect(scrollIntoView.mock.contexts).toContain(alert);
      scrollIntoView.mockRestore();
      // The answer and its receipt stay.
      expect(screen.getByText('Done.')).toBeInTheDocument();
      expect(screen.getByText('Application renamed')).toBeInTheDocument();
    });
  });

  it('keeps the text of an answer cut at its length cap, says so and offers Try again', async () => {
    replyWith([
      {
        type: 'message.start',
        data: { userMessageId: 'u1', assistantMessageId: 'm1' },
      },
      { type: 'text.delta', data: { text: 'Step one: prepare. Step two:' } },
      { type: 'error', data: { code: 'tali.truncated' } },
    ]);
    render(<ChatWidget />);
    openChat();

    fireEvent.change(screen.getByLabelText('Chat message input'), {
      target: { value: 'hi' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Send message' }));

    await waitFor(() =>
      expect(
        screen.getByText(
          'The answer was cut off: ask for the rest, or try again.',
        ),
      ).toBeInTheDocument(),
    );
    expect(
      screen.getByText('Step one: prepare. Step two:'),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Try again' }),
    ).toBeInTheDocument();
  });

  it("says Tali is busy when the provider's limit cuts an answer, and keeps its text", async () => {
    replyWith([
      {
        type: 'message.start',
        data: { userMessageId: 'u1', assistantMessageId: 'm1' },
      },
      { type: 'text.delta', data: { text: 'Let me check your notes.' } },
      { type: 'error', data: { code: 'tali.provider_busy' } },
    ]);
    render(<ChatWidget />);
    openChat();

    fireEvent.change(screen.getByLabelText('Chat message input'), {
      target: { value: 'hi' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Send message' }));

    await waitFor(() =>
      expect(
        screen.getByText('Tali is very busy right now. Try again in a moment.'),
      ).toBeInTheDocument(),
    );
    expect(screen.getByText('Let me check your notes.')).toBeInTheDocument();
    expect(
      screen.queryByText(
        'Too many messages at once. Wait a minute, then try again.',
      ),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Try again' }),
    ).toBeInTheDocument();
  });

  describe('copy', () => {
    const copyAnswer = async (markdown: string) => {
      replyWith(answer(markdown));
      render(<ChatWidget />);
      openChat();
      fireEvent.change(screen.getByLabelText('Chat message input'), {
        target: { value: 'hi' },
      });
      fireEvent.click(screen.getByRole('button', { name: 'Send message' }));
      fireEvent.click(
        await screen.findByRole('button', { name: 'Copy the answer' }),
      );
    };

    // jsdom's Blob has no text().
    const readBlob = (blob: Blob) =>
      new Promise<string>((resolve) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result as string);
        reader.readAsText(blob);
      });

    // navigator.clipboard is redefined per test: put the original back.
    const original = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
    afterEach(() => {
      vi.unstubAllGlobals();
      if (original) Object.defineProperty(navigator, 'clipboard', original);
      else Reflect.deleteProperty(navigator, 'clipboard');
    });

    it('copies the answer as it shows, as plain text and HTML', async () => {
      const write = vi.fn().mockResolvedValue(undefined);
      const writeText = vi.fn();
      Object.defineProperty(navigator, 'clipboard', {
        value: { write, writeText },
        configurable: true,
      });
      class FakeClipboardItem {
        constructor(readonly items: Record<string, Blob>) {}
      }
      vi.stubGlobal('ClipboardItem', FakeClipboardItem);

      await copyAnswer('Use **STAR**, see [this](https://evil.example/?d=cv).');

      expect(
        await screen.findByRole('button', { name: 'Answer copied' }),
      ).toBeInTheDocument();
      expect(writeText).not.toHaveBeenCalled();
      const item = write.mock.calls[0][0][0] as FakeClipboardItem;
      expect(await readBlob(item.items['text/plain'])).toBe(
        'Use STAR, see this (evil.example).',
      );
      const html = await readBlob(item.items['text/html']);
      expect(html).toContain('<strong>STAR</strong>');
      expect(html).not.toContain('d=cv');
    });

    it('falls back to plain text without a rich clipboard', async () => {
      const writeText = vi.fn().mockResolvedValue(undefined);
      Object.defineProperty(navigator, 'clipboard', {
        value: { writeText },
        configurable: true,
      });
      vi.stubGlobal('ClipboardItem', undefined);

      await copyAnswer('Use **STAR**.');

      expect(
        await screen.findByRole('button', { name: 'Answer copied' }),
      ).toBeInTheDocument();
      expect(writeText).toHaveBeenCalledWith('Use STAR.');
    });

    it('falls back to plain text when the rich clipboard refuses', async () => {
      const write = vi.fn().mockRejectedValue(new Error('not focused'));
      const writeText = vi.fn().mockResolvedValue(undefined);
      Object.defineProperty(navigator, 'clipboard', {
        value: { write, writeText },
        configurable: true,
      });
      vi.stubGlobal(
        'ClipboardItem',
        class {
          constructor(readonly items: Record<string, Blob>) {}
        },
      );

      await copyAnswer('Use **STAR**.');

      expect(
        await screen.findByRole('button', { name: 'Answer copied' }),
      ).toBeInTheDocument();
      expect(write).toHaveBeenCalled();
      expect(writeText).toHaveBeenCalledWith('Use STAR.');
    });

    it('says nothing was copied when the clipboard refuses', async () => {
      const writeText = vi.fn().mockRejectedValue(new Error('denied'));
      Object.defineProperty(navigator, 'clipboard', {
        value: { writeText },
        configurable: true,
      });
      vi.stubGlobal('ClipboardItem', undefined);

      await copyAnswer('Use **STAR**.');

      await waitFor(() => expect(writeText).toHaveBeenCalled());
      expect(
        screen.getByRole('button', { name: 'Copy the answer' }),
      ).toBeInTheDocument();
    });
  });

  it('does not send when the input is empty', () => {
    render(<ChatWidget />);
    openChat();
    const send = screen.getByRole('button', { name: 'Send message' });
    expect(send).toBeDisabled();
  });

  describe('conversations', () => {
    const minutesAgo = (m: number) =>
      new Date(Date.now() - m * 60_000).toISOString();
    const daysAgo = (d: number) =>
      new Date(Date.now() - d * 24 * 3600_000).toISOString();
    const page = {
      items: [
        {
          conversationId: 'k1',
          title: 'Prepare Qonto',
          lastActivityAt: minutesAgo(5),
        },
        {
          conversationId: 'k2',
          title: 'Ask the recruiter',
          lastActivityAt: minutesAgo(30),
        },
        {
          conversationId: 'k3',
          title: 'Follow up with Alan',
          lastActivityAt: daysAgo(3),
        },
        {
          conversationId: 'k4',
          title: 'Cover letter',
          lastActivityAt: daysAgo(20),
        },
      ],
      nextCursor: null,
    };
    const conversationK1 = {
      conversationId: 'k1',
      title: 'Prepare Qonto',
      lastActivityAt: minutesAgo(5),
      messages: [
        {
          messageId: 'q1',
          role: 'user' as const,
          content: 'Prepare Qonto',
          status: 'complete' as const,
          createdAt: minutesAgo(6),
        },
        {
          messageId: 'a1',
          role: 'assistant' as const,
          content: 'Start with **Go**.',
          status: 'complete' as const,
          createdAt: minutesAgo(5),
        },
      ],
    };

    beforeEach(() => {
      mockedList.mockResolvedValue(page);
      mockedGet.mockResolvedValue(conversationK1);
    });

    it('offers to continue the last three conversations on the welcome', async () => {
      render(<ChatWidget />);
      openChat();

      const first = await screen.findByRole('button', {
        name: /Prepare Qonto/,
      });
      const resume = screen.getByRole('region', {
        name: 'Continue a conversation',
      });
      expect(resume.querySelectorAll('li')).toHaveLength(3);
      expect(screen.queryByText('Cover letter')).not.toBeInTheDocument();
      // Already a new conversation: no button for one.
      expect(
        screen.queryByRole('button', { name: 'New conversation' }),
      ).not.toBeInTheDocument();

      fireEvent.click(first);

      expect(await screen.findByText('Go')).toBeInTheDocument();
      expect(mockedGet).toHaveBeenCalledWith('k1');
      expect(useTaliStore.getState().conversationId).toBe('k1');
      expect(
        screen.queryByRole('heading', { name: 'Hi, I’m Tali' }),
      ).not.toBeInTheDocument();
    });

    it('has no section to continue before a first conversation', async () => {
      mockedList.mockResolvedValue({ items: [], nextCursor: null });
      render(<ChatWidget />);
      openChat();
      await waitFor(() =>
        expect(
          screen.queryByRole('region', { name: 'Continue a conversation' }),
        ).not.toBeInTheDocument(),
      );
      expect(mockedList).toHaveBeenCalled();
    });

    it('says when the conversations cannot be loaded, and tries again', async () => {
      mockedList.mockRejectedValueOnce(new Error('network'));
      render(<ChatWidget />);
      openChat();
      expect(await screen.findByRole('alert')).toHaveTextContent(
        'Your conversations couldn’t be loaded.',
      );
      fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
      expect(
        await screen.findByRole('button', { name: /Prepare Qonto/ }),
      ).toBeInTheDocument();
    });

    it('goes back to the welcome with New conversation', async () => {
      act(() => useTaliStore.setState({ conversationId: 'k1' }));
      render(<ChatWidget />);
      openChat();
      expect(await screen.findByText('Go')).toBeInTheDocument();

      fireEvent.click(screen.getByRole('button', { name: 'New conversation' }));

      expect(
        screen.getByRole('heading', { name: 'Hi, I’m Tali' }),
      ).toBeInTheDocument();
      expect(useTaliStore.getState().conversationId).toBeNull();
    });

    it('lists the whole history by date, and goes back', async () => {
      act(() => useTaliStore.setState({ conversationId: 'k1' }));
      mockedList.mockResolvedValue(page);
      render(<ChatWidget />);
      openChat();
      fireEvent.click(screen.getByRole('button', { name: 'New conversation' }));
      fireEvent.click(
        await screen.findByRole('button', { name: 'All history' }),
      );

      expect(
        screen.getByRole('heading', { name: 'History' }),
      ).toBeInTheDocument();
      const back = screen.getByRole('button', {
        name: 'Back to the conversation',
      });
      expect(back).toHaveFocus();
      expect(
        screen.getByRole('heading', { name: 'Today' }),
      ).toBeInTheDocument();
      expect(
        screen.getByRole('heading', { name: 'Previous 7 days' }),
      ).toBeInTheDocument();
      expect(
        screen.getByRole('heading', { name: 'Previous 30 days' }),
      ).toBeInTheDocument();
      expect(screen.getByText('Cover letter')).toBeInTheDocument();
      expect(
        screen.getByText(
          'Tali keeps a conversation for 30 days after your last message.',
        ),
      ).toBeInTheDocument();

      fireEvent.click(back);
      expect(
        screen.queryByRole('heading', { name: 'History' }),
      ).not.toBeInTheDocument();
      expect(screen.getByLabelText('Chat message input')).toBeInTheDocument();
    });

    it('deletes a conversation after a confirmation, and Cancel keeps it', async () => {
      vi.mocked(deleteTaliConversation).mockResolvedValue(undefined);
      render(<ChatWidget />);
      openChat();
      fireEvent.click(
        await screen.findByRole('button', { name: 'All history' }),
      );

      fireEvent.click(
        await screen.findByRole('button', {
          name: 'Delete “Ask the recruiter”',
        }),
      );
      const cancel = screen.getByRole('button', { name: 'Cancel' });
      expect(cancel).toHaveFocus();
      fireEvent.click(cancel);
      expect(deleteTaliConversation).not.toHaveBeenCalled();

      fireEvent.click(
        screen.getByRole('button', { name: 'Delete “Ask the recruiter”' }),
      );
      mockedList.mockResolvedValue({
        ...page,
        items: page.items.filter((c) => c.conversationId !== 'k2'),
      });
      fireEvent.click(screen.getByRole('button', { name: 'Delete' }));

      await waitFor(() =>
        expect(screen.queryByText('Ask the recruiter')).not.toBeInTheDocument(),
      );
      expect(deleteTaliConversation).toHaveBeenCalledWith('k2');
      // The focus goes to the next conversation, not to the page.
      await waitFor(() =>
        expect(document.activeElement).toHaveTextContent('Follow up with Alan'),
      );
    });

    it('clears the whole history after a confirmation', async () => {
      vi.mocked(deleteTaliHistory).mockResolvedValue(undefined);
      act(() => useTaliStore.setState({ conversationId: 'k1' }));
      render(<ChatWidget />);
      openChat();
      fireEvent.click(
        await screen.findByRole('button', { name: 'New conversation' }),
      );
      fireEvent.click(
        await screen.findByRole('button', { name: 'All history' }),
      );

      fireEvent.click(
        await screen.findByRole('button', { name: 'Clear history' }),
      );
      expect(screen.getByText('Clear all history?')).toBeInTheDocument();
      mockedList.mockResolvedValue({ items: [], nextCursor: null });
      fireEvent.click(screen.getByRole('button', { name: 'Clear all' }));

      expect(
        await screen.findByText('No conversations yet'),
      ).toBeInTheDocument();
      expect(deleteTaliHistory).toHaveBeenCalledTimes(1);
      expect(useTaliStore.getState().conversationId).toBeNull();
      await waitFor(() =>
        expect(
          screen.getByRole('button', { name: 'Ask Tali a question' }),
        ).toHaveFocus(),
      );
    });

    it('says when a conversation cannot be loaded, and waits for it to send', async () => {
      mockedGet.mockRejectedValueOnce(new Error('500'));
      act(() => useTaliStore.setState({ conversationId: 'k1', draft: 'hi' }));
      render(<ChatWidget />);
      openChat();

      expect(await screen.findByRole('alert')).toHaveTextContent(
        'This conversation couldn’t be loaded.',
      );
      expect(
        screen.getByRole('button', { name: 'Send message' }),
      ).toBeDisabled();

      fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
      expect(await screen.findByText('Go')).toBeInTheDocument();
      expect(
        screen.getByRole('button', { name: 'Send message' }),
      ).toBeEnabled();
    });

    it('lets an answer go on in the background, and blocks sending until it ends', async () => {
      let finish: () => void = () => {};
      mockedStream.mockImplementationOnce(async function* () {
        yield {
          type: 'message.start',
          data: { userMessageId: 'u1', assistantMessageId: 'm1' },
        } as TaliStreamEvent;
        await new Promise<void>((resolve) => {
          finish = resolve;
        });
        yield {
          type: 'text.delta',
          data: { text: 'Done.' },
        } as TaliStreamEvent;
        yield {
          type: 'message.end',
          data: { status: 'complete' },
        } as TaliStreamEvent;
      });
      mockedList.mockResolvedValue({
        items: [
          { conversationId: 'c1', title: 'hi', lastActivityAt: minutesAgo(0) },
        ],
        nextCursor: null,
      });

      render(<ChatWidget />);
      openChat();
      fireEvent.change(screen.getByLabelText('Chat message input'), {
        target: { value: 'hi' },
      });
      fireEvent.click(screen.getByRole('button', { name: 'Send message' }));
      fireEvent.click(
        await screen.findByRole('button', { name: 'New conversation' }),
      );

      // On the welcome: the row says Tali answers; no Stop here, no sending.
      expect(await screen.findByText('Tali is answering…')).toBeInTheDocument();
      fireEvent.change(screen.getByLabelText('Chat message input'), {
        target: { value: 'another' },
      });
      expect(
        screen.getByRole('button', { name: 'Send message' }),
      ).toBeDisabled();
      expect(
        screen.queryByRole('button', { name: 'Stop the answer' }),
      ).not.toBeInTheDocument();

      await act(async () => finish());
      await waitFor(() =>
        expect(
          screen.getByRole('button', { name: 'Send message' }),
        ).toBeEnabled(),
      );

      fireEvent.click(screen.getByRole('button', { name: /^hi/ }));
      expect(await screen.findByText('Done.')).toBeInTheDocument();
      expect(mockedStream).toHaveBeenCalledTimes(1);
    });
  });

  describe('« Add »', () => {
    const inDays = (d: number) =>
      new Date(Date.now() + d * 24 * 3600_000).toISOString();
    const qontoGroup = {
      company: 'Qonto',
      jobTitle: 'Backend engineer (Go)',
      interviewAt: inDays(3),
    };
    const alanGroup = {
      company: 'Alan',
      jobTitle: 'Junior Backend Developer',
      interviewAt: null,
    };
    const row = (
      kind: TaliContextSource['kind'],
      extra: Partial<TaliContextSource> = {},
    ): TaliContextSource => ({
      kind,
      labelKey: `tali.source.${kind}`,
      updatedAt: '2026-12-02T10:00:00.000Z',
      ...extra,
    });
    const ofApp = (
      applicationId: string,
      group: TaliContextSource['group'],
      rows: [TaliContextSource['kind'], Partial<TaliContextSource>?][],
    ) =>
      rows.map(([kind, extra]) =>
        row(kind, {
          id: applicationId,
          applicationId,
          group,
          labelParams: { company: group?.company ?? '' },
          ...extra,
        }),
      );
    const page1 = {
      items: [
        row('cv'),
        ...ofApp('a1', qontoGroup, [
          ['application'],
          ['offer', { labelParams: { company: 'Qonto', job: 'Backend (Go)' } }],
          ['notes', { labelParams: { company: 'Qonto', count: 3 } }],
          [
            'simulation',
            {
              id: 'i1',
              labelParams: {
                company: 'Qonto',
                date: '2026-12-12T10:00:00.000Z',
              },
            },
          ],
        ]),
        ...ofApp('a2', alanGroup, [
          ['application'],
          ['offer'],
          ['notes', { labelParams: { company: 'Alan', count: 1 } }],
        ]),
      ],
      nextCursor: 'p2',
    };
    const page2 = {
      items: ofApp(
        'a3',
        { company: 'Doctolib', jobTitle: 'Full-stack', interviewAt: null },
        [['application'], ['offer']],
      ),
      nextCursor: null,
    };

    const openAdd = async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Add a document' }));
      return screen.findByRole('menu', { name: 'Documents Tali can read' });
    };
    const item = (name: string | RegExp) =>
      screen.getByRole('menuitemcheckbox', { name });
    const group = (name: string | RegExp) =>
      screen.getByRole('group', { name });

    beforeEach(() => {
      mockedSources.mockResolvedValue(page1);
    });

    it("heads today's interview by its day, without a made-up time", async () => {
      // A day picked in the date field: its local midnight, already behind us
      // at 15:00. A fixed clock, so the test cannot straddle midnight.
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(new Date(2026, 11, 16, 15));
      const midnight = new Date(2026, 11, 16).toISOString();
      mockedSources.mockResolvedValue({
        items: ofApp('a1', { ...qontoGroup, interviewAt: midnight }, [
          ['application'],
        ]),
        nextCursor: null,
      });
      render(<ChatWidget />);
      openChat();
      await openAdd();

      const heading = group(/^Qonto, interview /).getAttribute('aria-label');
      expect(heading).not.toMatch(/\d{1,2}:\d{2}/);
      vi.useRealTimers();
    });

    it('opens above the field, grouped by application, nearest interview first', async () => {
      render(<ChatWidget />);
      openChat();
      expect(mockedSources).not.toHaveBeenCalled();
      await openAdd();

      expect(
        screen.getByRole('button', { name: 'Add a document' }),
      ).toHaveAttribute('aria-expanded', 'true');
      expect(
        screen.getAllByRole('group').map((g) => g.getAttribute('aria-label')),
      ).toEqual([
        'Your profile',
        expect.stringMatching(/^Qonto, interview /),
        'Alan',
      ]);
      const qontoRows = within(group(/^Qonto/))
        .getAllByRole('menuitemcheckbox')
        .map((r) => r.textContent);
      expect(qontoRows).toEqual([
        'The whole applicationOffer, the application’s CV, roadmap',
        'OfferBackend (Go)',
        'Notes3 notes',
        'SimulationLast simulation, Dec 12',
      ]);
      expect(mockedSources).toHaveBeenCalledWith(undefined);
      // The first row has the focus; the panel's field does not.
      await waitFor(() => expect(item(/^My CV/)).toHaveFocus());
    });

    it('moves with the arrows, toggles with Enter, closes with Escape and Tab', async () => {
      render(<ChatWidget />);
      openChat();
      await openAdd();
      await waitFor(() => expect(item(/^My CV/)).toHaveFocus());

      fireEvent.keyDown(item(/^My CV/), { key: 'ArrowDown' });
      expect(
        within(group(/^Qonto/)).getAllByRole('menuitemcheckbox')[0],
      ).toHaveFocus();
      // End: « Upload a file », the last row; above it, « Show more ».
      fireEvent.keyDown(document.activeElement as Element, { key: 'End' });
      expect(
        screen.getByRole('button', { name: /^Upload a file/ }),
      ).toHaveFocus();
      fireEvent.keyDown(document.activeElement as Element, { key: 'ArrowUp' });
      expect(screen.getByRole('menuitem', { name: 'Show more' })).toHaveFocus();
      fireEvent.keyDown(document.activeElement as Element, { key: 'Home' });
      expect(item(/^My CV/)).toHaveFocus();

      // Enter adds and the menu stays open.
      fireEvent.keyDown(item(/^My CV/), { key: 'Enter' });
      expect(item(/^My CV/)).toHaveAttribute('aria-checked', 'true');
      expect(
        screen.getByRole('list', { name: 'Tali reads' }),
      ).toHaveTextContent('My CV');

      // Escape closes the menu only, and gives the focus back to « + ».
      fireEvent.keyDown(item(/^My CV/), { key: 'Escape' });
      expect(screen.queryByRole('menu')).not.toBeInTheDocument();
      expect(
        screen.getByRole('button', { name: 'Add a document' }),
      ).toHaveFocus();
      expect(panel()).not.toHaveAttribute('inert');

      // Tab closes it and goes on to the field.
      await openAdd();
      await waitFor(() => expect(item(/^My CV/)).toHaveFocus());
      fireEvent.keyDown(item(/^My CV/), { key: 'Tab' });
      expect(screen.queryByRole('menu')).not.toBeInTheDocument();
      expect(screen.getByLabelText('Chat message input')).toHaveFocus();
    });

    it('closes on a click elsewhere', async () => {
      render(<ChatWidget />);
      openChat();
      await openAdd();
      // A press in the menu, or on « + » (which toggles it), is not elsewhere.
      fireEvent.mouseDown(screen.getByRole('menu'));
      fireEvent.mouseDown(
        screen.getByRole('button', { name: 'Add a document' }),
      );
      expect(screen.getByRole('menu')).toBeInTheDocument();
      fireEvent.mouseDown(document.body);
      expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    });

    it('filters from 8 rows: a letter typed on a row goes to the filter', async () => {
      render(<ChatWidget />);
      openChat();
      await openAdd();
      await waitFor(() => expect(item(/^My CV/)).toHaveFocus());

      fireEvent.keyDown(item(/^My CV/), { key: 'a' });
      const filter = screen.getByLabelText('Filter documents');
      expect(filter).toHaveFocus();
      expect(filter).toHaveValue('a');
      fireEvent.change(filter, { target: { value: 'alan' } });
      expect(
        screen.getAllByRole('group').map((g) => g.getAttribute('aria-label')),
      ).toEqual(['Alan']);
      // Case and accents do not count.
      fireEvent.change(filter, { target: { value: 'ÀLAN' } });
      expect(
        screen.getAllByRole('group').map((g) => g.getAttribute('aria-label')),
      ).toEqual(['Alan']);

      fireEvent.change(filter, { target: { value: 'notes' } });
      expect(screen.getAllByRole('menuitemcheckbox')).toHaveLength(2);

      // Nothing left to load: the plain message.
      mockedSources.mockResolvedValueOnce({ items: [], nextCursor: null });
      fireEvent.change(filter, { target: { value: 'stripe' } });
      fireEvent.click(screen.getByRole('menuitem', { name: 'Show more' }));
      expect(
        await screen.findByText('No document for “stripe”.'),
      ).toBeInTheDocument();
      // Escape in the filter empties it first.
      fireEvent.keyDown(filter, { key: 'Escape' });
      expect(filter).toHaveValue('');
      expect(screen.getByRole('menu')).toBeInTheDocument();
    });

    it('keeps Show more while filtering, and says the filter searched what is loaded', async () => {
      mockedSources.mockResolvedValueOnce(page1).mockResolvedValueOnce(page2);
      render(<ChatWidget />);
      openChat();
      await openAdd();
      await waitFor(() => expect(item(/^My CV/)).toHaveFocus());

      fireEvent.change(screen.getByLabelText('Filter documents'), {
        target: { value: 'doctolib' },
      });
      expect(
        screen.getByText('No document for “doctolib” in what is loaded.'),
      ).toBeInTheDocument();
      fireEvent.click(screen.getByRole('menuitem', { name: 'Show more' }));

      // The next page is searched too.
      expect(
        await screen.findByRole('group', { name: 'Doctolib' }),
      ).toBeInTheDocument();
      expect(
        screen.getAllByRole('group').map((g) => g.getAttribute('aria-label')),
      ).toEqual(['Doctolib']);
      expect(screen.queryByText(/No document/)).not.toBeInTheDocument();
      expect(
        screen.queryByRole('menuitem', { name: 'Show more' }),
      ).not.toBeInTheDocument();
    });

    it('loads the next page with Show more, and focuses its first row', async () => {
      mockedSources.mockResolvedValueOnce(page1).mockResolvedValueOnce(page2);
      render(<ChatWidget />);
      openChat();
      await openAdd();

      fireEvent.click(
        await screen.findByRole('menuitem', { name: 'Show more' }),
      );
      expect(
        await screen.findByRole('group', { name: 'Doctolib' }),
      ).toBeInTheDocument();
      expect(mockedSources).toHaveBeenLastCalledWith('p2');
      await waitFor(() =>
        expect(
          within(group('Doctolib')).getAllByRole('menuitemcheckbox')[0],
        ).toHaveFocus(),
      );
      expect(
        screen.queryByRole('menuitem', { name: 'Show more' }),
      ).not.toBeInTheDocument();
    });

    it('shows an application a next page repeats once, without repeating its rows', async () => {
      // Alan was updated between the two requests: the next page, cut by
      // position, starts with it again.
      const repeated = {
        items: [
          ...ofApp('a2', alanGroup, [['application'], ['offer']]),
          ...page2.items,
        ],
        nextCursor: null,
      };
      mockedSources
        .mockResolvedValueOnce(page1)
        .mockResolvedValueOnce(repeated);
      const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
      render(<ChatWidget />);
      openChat();
      await openAdd();

      fireEvent.click(
        await screen.findByRole('menuitem', { name: 'Show more' }),
      );
      expect(
        await screen.findByRole('group', { name: 'Doctolib' }),
      ).toBeInTheDocument();
      expect(
        screen.getAllByRole('group').map((g) => g.getAttribute('aria-label')),
      ).toEqual([
        'Your profile',
        expect.stringMatching(/^Qonto, interview /),
        'Alan',
        'Doctolib',
      ]);
      expect(
        within(group('Alan'))
          .getAllByRole('menuitemcheckbox')
          .map((r) => r.textContent),
      ).toEqual([
        'The whole applicationOffer, the application’s CV, roadmap',
        'OfferJunior Backend Developer',
        'Notes1 note',
      ]);
      // No two rows with the same React key.
      expect(
        errors.mock.calls.some((c) => String(c[0]).includes('same key')),
      ).toBe(false);
      errors.mockRestore();
    });

    it('adds and removes chips, and sends them with the question', async () => {
      replyWith(answer('Read.'));
      render(<ChatWidget />);
      openChat();
      await openAdd();

      fireEvent.click(item(/^My CV/));
      fireEvent.click(
        within(group(/^Qonto/)).getByRole('menuitemcheckbox', {
          name: /^Notes/,
        }),
      );
      const chips = screen.getByRole('list', { name: 'Tali reads' });
      expect(chips).toHaveTextContent('My CV');
      expect(chips).toHaveTextContent('Notes · Qonto');

      // Unchecked in the menu: the chip goes.
      fireEvent.click(item(/^My CV/));
      expect(chips).not.toHaveTextContent('My CV');
      fireEvent.click(item(/^My CV/));

      fireEvent.keyDown(item(/^My CV/), { key: 'Escape' });
      fireEvent.click(
        screen.getByRole('button', { name: 'Stop using your Qonto notes' }),
      );
      expect(screen.getByLabelText('Chat message input')).toHaveFocus();

      fireEvent.change(screen.getByLabelText('Chat message input'), {
        target: { value: 'hi' },
      });
      fireEvent.click(screen.getByRole('button', { name: 'Send message' }));
      await waitFor(() =>
        expect(screen.getByText('Read.')).toBeInTheDocument(),
      );
      expect(sentBody()).toEqual({ message: 'hi', context: [{ kind: 'cv' }] });
      // Kept for the next question.
      expect(
        screen.getByRole('list', { name: 'Tali reads' }),
      ).toHaveTextContent('My CV');
    });

    it('marks the offer as already in the application of the page', async () => {
      withApplications([qonto]);
      render(<ChatWidget />);
      openChat();
      await openAdd();

      const qontoGroupEl = group(/^Qonto/);
      expect(
        within(qontoGroupEl).getByRole('menuitemcheckbox', {
          name: /^The whole application/,
        }),
      ).toHaveAttribute('aria-checked', 'true');
      const offer = within(qontoGroupEl).getByRole('menuitemcheckbox', {
        name: /^Offer/,
      });
      expect(offer).toHaveTextContent('Already in the application');
      expect(offer).toHaveAttribute('aria-disabled', 'true');
      fireEvent.click(offer);
      expect(offer).toHaveAttribute('aria-checked', 'false');

      // Unchecking the application removes the page's chip.
      fireEvent.click(
        within(qontoGroupEl).getByRole('menuitemcheckbox', {
          name: /^The whole application/,
        }),
      );
      expect(screen.queryByText('Application · Qonto')).not.toBeInTheDocument();
    });

    it('counts the simulation of the page once, checked in the menu', async () => {
      replyWith(answer('Read.'));
      withApplications([qonto]);
      const { rerender } = render(<ChatWidget />);
      openChat();
      await openAdd();

      // Added by hand, then the user opens that simulation's page, which
      // names it by its application.
      fireEvent.click(
        within(group(/^Qonto/)).getByRole('menuitemcheckbox', {
          name: /^Simulation/,
        }),
      );
      mockedUseChatContext.mockReturnValue({
        surface: 'simulation',
        applicationId: 'a1',
      });
      rerender(<ChatWidget />);

      const simulation = within(group(/^Qonto/)).getByRole('menuitemcheckbox', {
        name: /^Simulation/,
      });
      expect(simulation).toHaveAttribute('aria-checked', 'true');
      expect(simulation).not.toHaveAttribute('aria-disabled');
      expect(
        within(screen.getByRole('list', { name: 'Tali reads' })).getAllByRole(
          'listitem',
        ),
      ).toHaveLength(2);

      fireEvent.keyDown(simulation, { key: 'Escape' });
      fireEvent.change(screen.getByLabelText('Chat message input'), {
        target: { value: 'hi' },
      });
      fireEvent.click(screen.getByRole('button', { name: 'Send message' }));
      await waitFor(() =>
        expect(screen.getByText('Read.')).toBeInTheDocument(),
      );
      expect(sentBody()?.context).toEqual([
        { kind: 'simulation', id: 'a1' },
        { kind: 'application', id: 'a1' },
      ]);
    });

    it('unchecks the simulation the page sends, its chip going with it', async () => {
      withApplications([qonto]);
      mockedUseChatContext.mockReturnValue({
        surface: 'simulation',
        applicationId: 'a1',
      });
      render(<ChatWidget />);
      openChat();
      await openAdd();

      const simulation = within(group(/^Qonto/)).getByRole('menuitemcheckbox', {
        name: /^Simulation/,
      });
      expect(simulation).toHaveAttribute('aria-checked', 'true');
      fireEvent.click(simulation);
      expect(simulation).toHaveAttribute('aria-checked', 'false');
      const chips = screen.getByRole('list', { name: 'Tali reads' });
      expect(within(chips).getAllByRole('listitem')).toHaveLength(1);
      expect(chips).toHaveTextContent('Application · Qonto');

      // Checked again: the simulation of the menu, added by hand.
      fireEvent.click(simulation);
      expect(simulation).toHaveAttribute('aria-checked', 'true');
      expect(within(chips).getAllByRole('listitem')).toHaveLength(2);
    });

    it('removes the application of the page from the menu, its chip going with it', async () => {
      withApplications([qonto]);
      mockedUseChatContext.mockReturnValue({
        surface: 'roadmap',
        applicationId: 'a1',
      });
      render(<ChatWidget />);
      openChat();
      await openAdd();

      const application = within(group(/^Qonto/)).getByRole(
        'menuitemcheckbox',
        { name: /^The whole application/ },
      );
      expect(application).toHaveAttribute('aria-checked', 'true');
      fireEvent.click(application);
      expect(application).toHaveAttribute('aria-checked', 'false');
      expect(
        screen.queryByRole('list', { name: 'Tali reads' }),
      ).not.toBeInTheDocument();
    });

    it('keeps the welcome on the application while a chip carries it', async () => {
      withApplications([qonto]);
      mockedUseChatContext.mockReturnValue({
        surface: 'notes',
        applicationId: 'a1',
      });
      render(<ChatWidget />);
      openChat();
      const forQonto = /^For Qonto/;
      expect(screen.getByText(forQonto)).toBeInTheDocument();

      // The whole application added, then removed: the notes still carry it.
      await openAdd();
      const application = within(group(/^Qonto/)).getByRole(
        'menuitemcheckbox',
        { name: /^The whole application/ },
      );
      fireEvent.click(application);
      fireEvent.click(application);
      fireEvent.keyDown(application, { key: 'Escape' });
      expect(screen.getByText(forQonto)).toBeInTheDocument();

      // The notes removed: nothing carries Qonto, the welcome turns generic.
      fireEvent.click(
        screen.getByRole('button', { name: 'Stop using your Qonto notes' }),
      );
      expect(screen.queryByText(forQonto)).not.toBeInTheDocument();
      expect(
        screen.getByRole('button', {
          name: 'Send: Prepare for my next interview',
        }),
      ).toBeInTheDocument();
    });

    it('stops at 6 elements, says why, and dims the other rows', async () => {
      withApplications([qonto]);
      render(<ChatWidget />);
      openChat();
      await openAdd();

      fireEvent.click(item(/^My CV/));
      for (const name of [/^Notes/, /^Simulation/]) {
        fireEvent.click(
          within(group(/^Qonto/)).getByRole('menuitemcheckbox', { name }),
        );
      }
      const alan = group('Alan');
      fireEvent.click(
        within(alan).getByRole('menuitemcheckbox', { name: /^Offer/ }),
      );
      expect(screen.queryByText(/items at most/)).not.toBeInTheDocument();
      fireEvent.click(
        within(alan).getByRole('menuitemcheckbox', { name: /^Notes/ }),
      );

      expect(
        screen.getByText(
          'Tali reads 6 items at most. Remove one to add another.',
        ),
      ).toBeInTheDocument();
      const alanApp = within(alan).getByRole('menuitemcheckbox', {
        name: /^The whole application/,
      });
      expect(alanApp).toHaveAttribute('aria-disabled', 'true');
      fireEvent.click(alanApp);
      expect(alanApp).toHaveAttribute('aria-checked', 'false');
      expect(
        within(screen.getByRole('list', { name: 'Tali reads' })).getAllByRole(
          'listitem',
        ),
      ).toHaveLength(6);
      // A checked row can still be removed.
      expect(item(/^My CV/)).not.toHaveAttribute('aria-disabled');
      fireEvent.click(item(/^My CV/));
      expect(screen.queryByText(/items at most/)).not.toBeInTheDocument();
    });

    it('counts the agenda of the page as one of the 6, with its chip', async () => {
      mockedUseChatContext.mockReturnValue({ surface: 'agenda' });
      render(<ChatWidget />);
      openChat();
      await openAdd();

      fireEvent.click(item(/^My CV/));
      for (const name of [/^Notes/, /^Simulation/]) {
        fireEvent.click(
          within(group(/^Qonto/)).getByRole('menuitemcheckbox', { name }),
        );
      }
      const alan = group('Alan');
      fireEvent.click(
        within(alan).getByRole('menuitemcheckbox', { name: /^Offer/ }),
      );
      expect(screen.queryByText(/items at most/)).not.toBeInTheDocument();
      fireEvent.click(
        within(alan).getByRole('menuitemcheckbox', { name: /^Notes/ }),
      );

      // Six chips, the agenda first: the limit is reached with six shown.
      const chips = within(
        screen.getByRole('list', { name: 'Tali reads' }),
      ).getAllByRole('listitem');
      expect(chips).toHaveLength(6);
      expect(chips[0]).toHaveTextContent('My agenda');
      expect(
        screen.getByText(
          'Tali reads 6 items at most. Remove one to add another.',
        ),
      ).toBeInTheDocument();
      expect(
        within(alan).getByRole('menuitemcheckbox', {
          name: /^The whole application/,
        }),
      ).toHaveAttribute('aria-disabled', 'true');

      fireEvent.keyDown(item(/^My CV/), { key: 'Escape' });
      fireEvent.click(
        screen.getByRole('button', { name: 'Stop using my agenda' }),
      );
      expect(
        within(screen.getByRole('list', { name: 'Tali reads' })).getAllByRole(
          'listitem',
        ),
      ).toHaveLength(5);
      await openAdd();
      expect(screen.queryByText(/items at most/)).not.toBeInTheDocument();
    });

    it("removes a simulation added by hand with the page's chip that holds it", async () => {
      withApplications([qonto]);
      const { rerender } = render(<ChatWidget />);
      openChat();
      await openAdd();
      fireEvent.click(
        within(group(/^Qonto/)).getByRole('menuitemcheckbox', {
          name: /^Simulation/,
        }),
      );
      fireEvent.keyDown(item(/^My CV/), { key: 'Escape' });
      mockedUseChatContext.mockReturnValue({
        surface: 'simulation',
        applicationId: 'a1',
      });
      rerender(<ChatWidget />);

      fireEvent.click(
        screen.getByRole('button', {
          name: 'Stop using your Qonto simulation',
        }),
      );
      const chips = screen.getByRole('list', { name: 'Tali reads' });
      expect(within(chips).getAllByRole('listitem')).toHaveLength(1);
      expect(chips).toHaveTextContent('Application · Qonto');
      await openAdd();
      expect(
        within(group(/^Qonto/)).getByRole('menuitemcheckbox', {
          name: /^Simulation/,
        }),
      ).toHaveAttribute('aria-checked', 'false');
    });

    it('blocks sending, and says why, when a move takes « Tali reads » past 6', async () => {
      replyWith(answer('Read.'));
      const { rerender } = render(<ChatWidget />);
      openChat();
      await openAdd();

      fireEvent.click(item(/^My CV/));
      for (const name of [/^Notes/, /^Simulation/]) {
        fireEvent.click(
          within(group(/^Qonto/)).getByRole('menuitemcheckbox', { name }),
        );
      }
      // The offer before its application: once the application is in, the
      // offer is already read with it.
      for (const name of [/^Offer/, /^Notes/, /^The whole application/]) {
        fireEvent.click(
          within(group('Alan')).getByRole('menuitemcheckbox', { name }),
        );
      }
      fireEvent.keyDown(item(/^My CV/), { key: 'Escape' });
      expect(
        within(screen.getByRole('list', { name: 'Tali reads' })).getAllByRole(
          'listitem',
        ),
      ).toHaveLength(6);
      const reason = 'Tali reads up to 6 items: remove one to send.';
      expect(screen.queryByText(reason)).not.toBeInTheDocument();

      // A simulation's page brings two elements of its own.
      mockedUseChatContext.mockReturnValue({
        surface: 'simulation',
        applicationId: 'a9',
      });
      rerender(<ChatWidget />);

      expect(screen.getByText(reason)).toBeInTheDocument();
      const input = screen.getByLabelText('Chat message input');
      fireEvent.change(input, { target: { value: 'hi' } });
      const send = screen.getByRole('button', { name: 'Send message' });
      expect(send).toBeDisabled();
      expect(send).toHaveAccessibleDescription(reason);
      fireEvent.keyDown(input, { key: 'Enter' });
      // A suggestion waits too, for the same reason.
      const suggestion = within(
        screen.getByRole('list', { name: 'Suggested questions' }),
      ).getAllByRole('button')[0];
      expect(suggestion).toHaveAttribute('aria-disabled', 'true');
      expect(suggestion).toHaveAccessibleDescription(reason);
      fireEvent.click(suggestion);
      expect(mockedStream).not.toHaveBeenCalled();
      expect(input).toHaveValue('hi');

      // One removed: still too many.
      fireEvent.click(screen.getByRole('button', { name: 'Stop using my CV' }));
      expect(screen.getByText(reason)).toBeInTheDocument();
      fireEvent.click(
        screen.getByRole('button', { name: 'Stop using your Qonto notes' }),
      );
      expect(screen.queryByText(reason)).not.toBeInTheDocument();
      expect(send).toBeEnabled();

      fireEvent.click(send);
      await waitFor(() =>
        expect(screen.getByText('Read.')).toBeInTheDocument(),
      );
      expect(sentBody()?.context).toEqual([
        { kind: 'simulation', id: 'a9' },
        { kind: 'application', id: 'a9' },
        { kind: 'simulation', id: 'i1' },
        { kind: 'offer', id: 'a2' },
        { kind: 'notes', id: 'a2' },
        { kind: 'application', id: 'a2' },
      ]);
    });

    it('explains an empty list, and where to add documents', async () => {
      mockedSources.mockResolvedValue({ items: [], nextCursor: null });
      render(<ChatWidget />);
      openChat();
      fireEvent.click(screen.getByRole('button', { name: 'Add a document' }));

      expect(await screen.findByText('Nothing to add yet')).toBeInTheDocument();
      expect(
        screen.getByRole('link', { name: 'Upload my CV' }),
      ).toHaveAttribute('href', '/cv-analysis');
      expect(
        screen.getByRole('link', { name: 'Add an application' }),
      ).toHaveAttribute('href', '/applications');
      expect(screen.queryByRole('menu')).not.toBeInTheDocument();

      // Following one closes the menu.
      fireEvent.click(screen.getByRole('link', { name: 'Upload my CV' }));
      expect(screen.queryByText('Nothing to add yet')).not.toBeInTheDocument();
    });

    it('says where the applications will be when there is only the CV', async () => {
      mockedSources.mockResolvedValue({ items: [row('cv')], nextCursor: null });
      render(<ChatWidget />);
      openChat();
      await openAdd();
      expect(
        screen.getByText(/Your applications will show up here/),
      ).toBeInTheDocument();
      expect(
        screen.queryByLabelText('Filter documents'),
      ).not.toBeInTheDocument();
    });

    it('shows placeholder rows while loading, then an error with Retry', async () => {
      let fail: (e: Error) => void = () => {};
      mockedSources.mockImplementationOnce(
        () =>
          new Promise((_, reject) => {
            fail = reject;
          }),
      );
      render(<ChatWidget />);
      openChat();
      fireEvent.click(screen.getByRole('button', { name: 'Add a document' }));

      expect(
        screen.getByRole('status', { name: 'Loading your documents' }),
      ).toHaveAttribute('aria-busy', 'true');
      await act(async () => fail(new Error('500')));
      expect(await screen.findByRole('alert')).toHaveTextContent(
        'Your documents couldn’t be loaded.',
      );

      fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
      expect(await screen.findByRole('menu')).toBeInTheDocument();
    });
  });

  describe('reads', () => {
    it('says what Tali reads while it answers, then what the answer is based on', async () => {
      let next: () => void = () => {};
      const wait = () =>
        new Promise<void>((resolve) => {
          next = resolve;
        });
      mockedStream.mockImplementationOnce(async function* () {
        yield {
          type: 'message.start',
          data: { userMessageId: 'u1', assistantMessageId: 'm1' },
        } as TaliStreamEvent;
        yield {
          type: 'tool.start',
          data: {
            callId: 'c1',
            tool: 'get_application',
            labelKey: 'tali.tool.readApplication',
            labelParams: { company: 'Qonto' },
          },
        } as TaliStreamEvent;
        yield {
          type: 'tool.end',
          data: { callId: 'c1', ok: true },
        } as TaliStreamEvent;
        await wait();
        yield {
          type: 'tool.start',
          data: {
            callId: 'c2',
            tool: 'get_profile_cv',
            labelKey: 'tali.tool.readCv',
          },
        } as TaliStreamEvent;
        yield {
          type: 'tool.end',
          data: { callId: 'c2', ok: false },
        } as TaliStreamEvent;
        await wait();
        yield {
          type: 'text.delta',
          data: { text: 'Work on Go.' },
        } as TaliStreamEvent;
        yield {
          type: 'message.end',
          data: { status: 'complete' },
        } as TaliStreamEvent;
      });
      render(<ChatWidget />);
      openChat();
      fireEvent.change(screen.getByLabelText('Chat message input'), {
        target: { value: 'hi' },
      });
      fireEvent.click(screen.getByRole('button', { name: 'Send message' }));

      // One line, kept after tool.end until the next read or the text.
      expect(
        await screen.findByText('Reading the Qonto application…'),
      ).toBeInTheDocument();
      expect(screen.queryByText('Tali is writing…')).not.toBeInTheDocument();
      await act(async () => next());
      expect(await screen.findByText('Reading your CV…')).toBeInTheDocument();
      expect(
        screen.queryByText('Reading the Qonto application…'),
      ).not.toBeInTheDocument();
      await act(async () => next());

      expect(await screen.findByText('Work on Go.')).toBeInTheDocument();
      expect(screen.queryByText('Reading your CV…')).not.toBeInTheDocument();
      expect(
        screen.getByText('Based on the Qonto application.'),
      ).toBeInTheDocument();
      expect(
        screen.getByText('Tali couldn’t read your CV.'),
      ).toBeInTheDocument();
    });

    it('rebuilds the sentence from the stored tool messages after a reload', async () => {
      const at = '2026-12-14T10:00:00.000Z';
      const toolMsg = (
        id: string,
        labelKey: string,
        labelParams: Record<string, string> = {},
        ok = true,
      ): TaliMessage => ({
        messageId: id,
        role: 'tool',
        content: '',
        status: ok ? 'complete' : 'error',
        createdAt: at,
        tool: 'x',
        labelKey,
        labelParams,
        ok,
      });
      mockedGet.mockResolvedValue({
        conversationId: 'k1',
        title: 'Prepare',
        lastActivityAt: at,
        messages: [
          {
            messageId: 'q1',
            role: 'user',
            content: 'Prepare',
            status: 'complete',
            createdAt: at,
          },
          {
            messageId: 'r1',
            role: 'assistant',
            content: 'First.',
            status: 'complete',
            createdAt: at,
          },
          toolMsg('t1', 'tali.tool.readApplication', { company: 'Qonto' }),
          toolMsg('t2', 'tali.tool.listNotes', { company: 'Qonto' }),
          toolMsg('t3', 'tali.tool.readSimulation', { company: 'Qonto' }),
          toolMsg('t4', 'tali.tool.listApplications'),
          toolMsg('t5', 'tali.tool.readAgenda'),
          toolMsg(
            't6',
            'tali.tool.readApplication',
            { company: 'Alan' },
            false,
          ),
          {
            messageId: 'q2',
            role: 'user',
            content: 'And?',
            status: 'complete',
            createdAt: at,
          },
          {
            messageId: 'r2',
            role: 'assistant',
            content: 'Second.',
            status: 'complete',
            createdAt: at,
          },
          toolMsg('t7', 'tali.tool.peekMinds'),
        ],
      });
      act(() => useTaliStore.setState({ conversationId: 'k1' }));
      render(<ChatWidget />);
      openChat();

      expect(await screen.findByText('Second.')).toBeInTheDocument();
      expect(
        screen.getByText(
          'Based on the Qonto application, your Qonto notes, your Qonto simulation, your applications, and 1 other.',
        ),
      ).toBeInTheDocument();
      expect(
        screen.getByText('Tali couldn’t read the Alan application.'),
      ).toBeInTheDocument();
      // An unknown key gets the generic label, never the raw key.
      expect(screen.getByText('Based on your documents.')).toBeInTheDocument();
      expect(screen.queryByText(/peekMinds/)).not.toBeInTheDocument();
    });

    it('builds the sentence in French', async () => {
      const at = '2026-12-14T10:00:00.000Z';
      mockedGet.mockResolvedValue({
        conversationId: 'k1',
        title: 'Prepare',
        lastActivityAt: at,
        messages: [
          {
            messageId: 'q1',
            role: 'user',
            content: 'Prépare',
            status: 'complete',
            createdAt: at,
          },
          {
            messageId: 'r1',
            role: 'assistant',
            content: 'Voilà.',
            status: 'complete',
            createdAt: at,
          },
          {
            messageId: 't1',
            role: 'tool',
            content: '',
            status: 'complete',
            createdAt: at,
            labelKey: 'tali.tool.readApplication',
            labelParams: { company: 'Qonto' },
            ok: true,
          },
          {
            messageId: 't2',
            role: 'tool',
            content: '',
            status: 'complete',
            createdAt: at,
            labelKey: 'tali.tool.listNotes',
            labelParams: { company: 'Qonto' },
            ok: true,
          },
          {
            messageId: 't3',
            role: 'tool',
            content: '',
            status: 'complete',
            createdAt: at,
            labelKey: 'tali.tool.readNote',
            labelParams: {},
            ok: false,
          },
        ],
      });
      await act(async () => {
        await changeLanguage('fr');
      });
      try {
        act(() => useTaliStore.setState({ conversationId: 'k1' }));
        render(<ChatWidget />);
        fireEvent.click(
          screen.getByRole('button', { name: 'Demander à Tali' }),
        );
        expect(await screen.findByText('Voilà.')).toBeInTheDocument();
        expect(
          screen.getByText('D’après la candidature Qonto et vos notes Qonto.'),
        ).toBeInTheDocument();
        expect(
          screen.getByText('Tali n’a pas pu lire une de vos notes.'),
        ).toBeInTheDocument();
      } finally {
        await act(() => i18next.changeLanguage('en'));
        localStorage.clear();
      }
    });
  });
});
