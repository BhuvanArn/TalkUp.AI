import { AskTali } from '@/components/organisms/sidebar/AskTali';
import { useChatContext } from '@/hooks/ui/useChatContext';
import { changeLanguage } from '@/i18n';
import { sendChatMessage } from '@/services/ai/http';
import { useApplications } from '@/services/applications/hooks';
import type { Application } from '@/services/applications/types';
import useTaliStore from '@/stores/useTaliStore';
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import i18next from 'i18next';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ChatWidget as Panel } from './ChatWidget';

// The panel opens from "Ask Tali" in the nav (G1): render both, as the app does.
const ChatWidget = () => (
  <>
    <AskTali />
    <Panel />
  </>
);

vi.mock('@/services/ai/http', () => ({
  sendChatMessage: vi.fn(),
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

const mockedSendChatMessage = vi.mocked(sendChatMessage);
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
  afterEach(() => {
    vi.clearAllMocks();
    // clearAllMocks resets call history but not implementations set via
    // mockReturnValue — restore the default so a context test doesn't leak.
    mockedUseChatContext.mockReturnValue(undefined);
    withApplications([]);
    act(() => useTaliStore.setState({ isOpen: false }));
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
    mockedSendChatMessage.mockResolvedValueOnce({ reply: 'Kept.' });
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
    expect(mockedSendChatMessage).not.toHaveBeenCalled();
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
    mockedSendChatMessage.mockResolvedValueOnce({ reply: 'Start with Go.' });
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
    expect(mockedSendChatMessage).toHaveBeenCalledWith({
      message: 'What should I prepare for my Qonto interview?',
      history: [],
      context: { surface: 'next-interview', applicationId: 'a1' },
    });
  });

  it('stops grounding on the application once its chip is removed', async () => {
    withApplications([qonto]);
    mockedSendChatMessage.mockResolvedValueOnce({ reply: 'Sure.' });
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
    expect(mockedSendChatMessage).toHaveBeenCalledWith({
      message: 'hi',
      history: [],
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

    it('re-renders the timestamps and the error reply in the new language', async () => {
      mockedSendChatMessage.mockRejectedValueOnce(new Error('network'));
      render(<ChatWidget />);
      openChat();

      fireEvent.change(screen.getByLabelText('Chat message input'), {
        target: { value: 'hi' },
      });
      fireEvent.click(screen.getByRole('button', { name: 'Send message' }));
      await waitFor(() =>
        expect(screen.getByText(/could not reach Tali/)).toBeInTheDocument(),
      );
      expect(screen.getAllByText(/^\d{2}:\d{2}\s[AP]M$/)).toHaveLength(2);

      await act(() => changeLanguage('fr'));

      expect(
        screen.getByText(/impossible de joindre Tali/),
      ).toBeInTheDocument();
      expect(screen.getAllByText(/^\d{2}:\d{2}$/)).toHaveLength(2);
      expect(screen.queryByText(/[AP]M$/)).not.toBeInTheDocument();
    });
  });

  it('does not scroll the message list again while the user types', () => {
    render(<ChatWidget />);
    openChat();
    const scrollSpy = vi.spyOn(Element.prototype, 'scrollIntoView');

    const input = screen.getByLabelText('Chat message input');
    fireEvent.change(input, { target: { value: 'h' } });
    fireEvent.change(input, { target: { value: 'he' } });
    fireEvent.change(input, { target: { value: 'hey' } });

    expect(scrollSpy).not.toHaveBeenCalled();
    scrollSpy.mockRestore();
  });

  it('sends a user message and shows the assistant reply from the API', async () => {
    mockedSendChatMessage.mockResolvedValueOnce({
      reply: 'Use the STAR method.',
    });

    render(<ChatWidget />);
    openChat();

    const input = screen.getByLabelText('Chat message input');
    fireEvent.change(input, { target: { value: 'Hello there' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send message' }));

    expect(screen.getByText('Hello there')).toBeInTheDocument();

    await waitFor(() =>
      expect(screen.getByText('Use the STAR method.')).toBeInTheDocument(),
    );

    // No prior turn: the history is empty.
    expect(mockedSendChatMessage).toHaveBeenCalledWith({
      message: 'Hello there',
      history: [],
    });
  });

  it('forwards the current page context to the API', async () => {
    mockedUseChatContext.mockReturnValue({
      surface: 'roadmap',
      applicationId: 'app-1',
    });
    mockedSendChatMessage.mockResolvedValueOnce({ reply: 'Prioritise K8s.' });

    render(<ChatWidget />);
    openChat();

    const input = screen.getByLabelText('Chat message input');
    fireEvent.change(input, { target: { value: 'what should I focus on?' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send message' }));

    await waitFor(() =>
      expect(screen.getByText('Prioritise K8s.')).toBeInTheDocument(),
    );

    expect(mockedSendChatMessage).toHaveBeenCalledWith({
      message: 'what should I focus on?',
      history: [],
      context: { surface: 'roadmap', applicationId: 'app-1' },
    });
  });

  it('sends prior turns as history on the second message', async () => {
    mockedSendChatMessage
      .mockResolvedValueOnce({ reply: 'First reply.' })
      .mockResolvedValueOnce({ reply: 'Second reply.' });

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

    expect(mockedSendChatMessage).toHaveBeenLastCalledWith({
      message: 'second',
      history: [
        { role: 'user', content: 'first' },
        { role: 'assistant', content: 'First reply.' },
      ],
    });
  });

  it('shows a fallback message when the API call fails', async () => {
    mockedSendChatMessage.mockRejectedValueOnce(new Error('network'));

    render(<ChatWidget />);
    openChat();

    const input = screen.getByLabelText('Chat message input');
    fireEvent.change(input, { target: { value: 'hi' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send message' }));

    await waitFor(() =>
      expect(screen.getByText(/could not reach Tali/)).toBeInTheDocument(),
    );
  });

  it('does not send when the input is empty', () => {
    render(<ChatWidget />);
    openChat();
    const send = screen.getByRole('button', { name: 'Send message' });
    expect(send).toBeDisabled();
  });
});
