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
  listTaliConversations,
} from '@/services/tali/http';
import { TaliHttpError, streamTali } from '@/services/tali/stream';
import type { TaliStreamEvent } from '@/services/tali/types';
import useTaliStore from '@/stores/useTaliStore';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  act,
  fireEvent,
  render as rtlRender,
  screen,
  waitFor,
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
const render = (ui: React.ReactElement) => {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return rtlRender(
    <QueryClientProvider client={client}>{ui}</QueryClientProvider>,
  );
};

vi.mock('@/services/tali/http', () => ({
  createTaliConversation: vi.fn(),
  getTaliConversation: vi.fn(),
  listTaliConversations: vi.fn(),
  deleteTaliConversation: vi.fn(),
  deleteTaliHistory: vi.fn(),
}));

vi.mock('@/services/tali/stream', async (importActual) => ({
  ...(await importActual<typeof import('@/services/tali/stream')>()),
  streamTali: vi.fn(),
}));

// The widget derives page context from the router; stub the hook so it can
// render outside a RouterProvider and so we can assert what it forwards.
vi.mock('@/hooks/ui/useChatContext', () => ({
  useChatContext: vi.fn(() => undefined),
}));

// Welcome suggestions come from the user's applications.
vi.mock('@/services/applications/hooks', () => ({
  useApplications: vi.fn(() => ({ data: [] })),
}));

const mockedCreate = vi.mocked(createTaliConversation);
const mockedStream = vi.mocked(streamTali);
const mockedList = vi.mocked(listTaliConversations);
const mockedGet = vi.mocked(getTaliConversation);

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
    mockedCreate.mockResolvedValue({
      conversationId: 'c1',
      createdAt: '2026-12-10T10:00:00.000Z',
    });
  });

  afterEach(() => {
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
      screen.getByRole('button', { name: 'Prepare for my next interview' }),
    ).toBeInTheDocument();
    // No application to ground on: no chip.
    expect(
      screen.queryByRole('button', { name: /Stop using/ }),
    ).not.toBeInTheDocument();
  });

  it('drops a suggestion into the field without sending it', () => {
    render(<ChatWidget />);
    openChat();
    fireEvent.click(
      screen.getByRole('button', { name: 'Prepare for my next interview' }),
    );
    const input = screen.getByLabelText('Chat message input');
    expect(input).toHaveValue('Prepare for my next interview');
    expect(input).toHaveFocus();
    expect(mockedStream).not.toHaveBeenCalled();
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
      screen.queryByRole('button', { name: 'Sum up my roadmap in 3 points' }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole('button', {
        name: 'Practise answering “Tell me about yourself”',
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
        name: 'What should I prepare for my Qonto interview?',
      }),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Send message' }));

    await waitFor(() =>
      expect(screen.getByText('Start with Go.')).toBeInTheDocument(),
    );
    expect(sentBody()).toEqual({
      message: 'What should I prepare for my Qonto interview?',
      context: [{ kind: 'application', id: 'a1' }],
    });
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
      screen.getByRole('button', { name: 'Prepare for my next interview' }),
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
});
