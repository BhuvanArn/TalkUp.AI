import { AuthProvider } from '@/contexts/AuthContext';
import {
  useAudioPlayback,
  useAudioStreaming,
  useInterviewSession,
} from '@/hooks/simulation';
import { changeLanguage } from '@/i18n';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  RouterProvider,
  createMemoryHistory,
  createRouter,
} from '@tanstack/react-router';
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import i18next from 'i18next';
import { useEffect } from 'react';
import { ReadyState } from 'react-use-websocket';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { Route as SimulationsRoute } from './simulations';

const localStorageMock = {
  getItem: vi.fn(() => null),
  setItem: vi.fn(),
  removeItem: vi.fn(),
  clear: vi.fn(),
};

Object.defineProperty(window, 'localStorage', {
  value: localStorageMock,
});

vi.mock('@/utils/auth.guards', () => ({
  createAuthGuard: vi.fn(() => () => Promise.resolve()),
}));

const mockConnect = vi.fn();
const mockDisconnect = vi.fn();

vi.mock('react-use-websocket', () => ({
  default: vi.fn(() => ({
    sendMessage: vi.fn(),
    sendJsonMessage: vi.fn(),
    lastMessage: null,
    lastJsonMessage: null,
    readyState: ReadyState.CLOSED,
    getWebSocket: vi.fn(() => ({ close: vi.fn() })),
    connect: mockConnect,
    disconnect: mockDisconnect,
  })),
  ReadyState: {
    CONNECTING: 0,
    OPEN: 1,
    CLOSING: 2,
    CLOSED: 3,
    UNINSTANTIATED: -1,
  },
}));

const mockCreateInterview = vi.fn();

vi.mock('@/services/ai/http', () => ({
  createInterview: (...args: any[]) => mockCreateInterview(...args),
}));

const mockHandleStreamToggle = vi.fn();

const defaultAudioPlaybackReturn = {
  isAiSpeaking: false,
  simulationComplete: false,
  stopPlayback: vi.fn(),
  error: null,
  transcript: null,
  speechTurn: null,
  phase: null,
  setAvatarSpeaking: vi.fn(),
  replaySpeechTurnDirect: vi.fn(),
};

vi.mock('@/hooks/simulation', () => ({
  useSimulationWebSocket: vi.fn(() => ({
    sendMessage: vi.fn(),
    sendJsonMessage: vi.fn(),
    sendPing: vi.fn(),
    lastMessage: null,
    lastJsonMessage: null,
    readyState: 1, // Open
    connect: mockConnect,
    disconnect: mockDisconnect,
  })),
  useAudioPlayback: vi.fn(() => defaultAudioPlaybackReturn),
  useRecruiterAvatarCapability: vi.fn(() => ({
    mode: 'fallback',
    avatarUrl: '/avatars/recruiter-professional.glb',
    fallbackReason: null,
    retry3d: vi.fn(),
  })),
  useAudioStreaming: vi.fn(() => ({
    isListening: false,
    isSpeaking: false,
    isRecording: false,
    packetsSent: 0,
    supportedMimeType: 'audio/webm',
    error: null,
  })),
  useInterviewSession: vi.fn(() => ({
    isCallActive: false,
    inputUrl: '',
    handleStreamToggle: mockHandleStreamToggle,
  })),
  useVerbalAnalysis: vi.fn(() => ({
    analysis: {
      latest: null,
      aggregate: null,
      history: [],
    },
  })),
  useTimeLeft: vi.fn(() => 900),
  useDeviceCheck: vi.fn(() => ({
    micState: 'granted',
    micStream: null,
    requestMic: vi.fn(),
    cameraStream: null,
    cameraFailed: false,
    toggleCamera: vi.fn(),
  })),
}));

vi.mock('@/hooks/streams/useAudioAnalyzer', () => ({
  useAudioAnalyzer: () => ({ isSpeaking: false, audioLevel: 0 }),
}));

// The room opens the microphone itself; here it is live as soon as it mounts.
const micStream = {} as MediaStream;

vi.mock('@/components/organisms/simulation-video-area', () => ({
  default: function VideoAreaMock({
    onStreamChange,
    onTogglePanel,
    onLeave,
  }: {
    onStreamChange?: (stream: MediaStream) => void;
    onTogglePanel?: (tab: 'transcript') => void;
    onLeave?: () => void;
  }) {
    useEffect(() => {
      onStreamChange?.(micStream);
    }, [onStreamChange]);
    return (
      <>
        <button type="button" onClick={() => onTogglePanel?.('transcript')}>
          Transcript
        </button>
        <button type="button" onClick={onLeave}>
          Leave
        </button>
      </>
    );
  },
}));

const rootRoute = createRouter({
  routeTree: SimulationsRoute,
}).routeTree;

const router = createRouter({
  routeTree: rootRoute,
  history: createMemoryHistory(),
});

const renderWithProviders = (component: React.ReactElement) => {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });

  return render(
    <QueryClientProvider client={queryClient}>
      <AuthProvider>{component}</AuthProvider>
    </QueryClientProvider>,
  );
};

/**
 * Test suite for the Simulations component.
 * Verifies that the WebSocket simulations interface renders correctly.
 */
describe('Simulations', () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    // The debug panel is gated behind VITE_SHOW_WS_DEBUG; enable it so the
    // panel-rendering assertions below have something to find.
    vi.stubEnv('VITE_SHOW_WS_DEBUG', 'true');
    router.history.push('/simulations?personaId=sophie-martin');

    await act(async () => {
      await router.load();
    });
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  /** From the briefing into the room. */
  const enterRoom = async () => {
    renderWithProviders(<RouterProvider router={router} />);
    fireEvent.click(
      await screen.findByRole('button', { name: 'Start the interview' }),
    );
  };

  const openTab = async (name: string) => {
    fireEvent.click(await screen.findByRole('button', { name: 'Transcript' }));
    fireEvent.click(screen.getByRole('tab', { name }));
  };

  it('shows the recruiter page first, then the briefing', async () => {
    router.history.push('/simulations');
    renderWithProviders(<RouterProvider router={router} />);

    const confirm = await screen.findByRole('button', {
      name: /use this recruiter/i,
    });
    expect(confirm).toBeDisabled();

    fireEvent.click(screen.getByRole('radio', { name: /Louis Moreau/i }));
    fireEvent.click(confirm);

    expect(
      await screen.findByRole('heading', {
        name: 'Your interview with Louis Moreau',
      }),
    ).toBeInTheDocument();
  });

  it('does not start the call before the button of the briefing', async () => {
    renderWithProviders(<RouterProvider router={router} />);

    await screen.findByRole('button', { name: 'Start the interview' });
    expect(useInterviewSession).not.toHaveBeenCalled();
    expect(mockHandleStreamToggle).not.toHaveBeenCalled();
  });

  it('goes back to the recruiter page from the briefing', async () => {
    renderWithProviders(<RouterProvider router={router} />);

    fireEvent.click(
      await screen.findByRole('button', { name: 'Change recruiter' }),
    );

    expect(
      await screen.findByRole('radio', { name: /Louis Moreau/i }),
    ).toBeInTheDocument();
  });

  it('starts the interview once the microphone is live in the room', async () => {
    await enterRoom();

    await waitFor(() => {
      expect(mockHandleStreamToggle).toHaveBeenCalledWith(true);
    });
    expect(screen.getByRole('timer')).toHaveTextContent('15:00 left');
    expect(screen.getByRole('list', { name: 'Interview steps' })).toBeVisible();
  });

  it('keeps the debug and analysis panels behind the Analysis tab', async () => {
    await enterRoom();
    await openTab('Analysis');

    expect(
      screen.getByRole('heading', { name: /WebSocket Connection/i }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: /Send JSON Message/i }),
    ).toBeInTheDocument();
    expect(screen.getByText(/Verbal analysis/i)).toBeInTheDocument();
  });

  it('asks before leaving, and says what will be analysed', async () => {
    await enterRoom();
    fireEvent.click(await screen.findByRole('button', { name: 'Leave' }));

    const dialog = screen.getByRole('dialog', {
      name: 'Leave the interview?',
    });
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    const stay = screen.getByRole('button', { name: 'Keep going' });
    expect(stay).toHaveFocus();

    fireEvent.click(stay);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(mockHandleStreamToggle).not.toHaveBeenCalledWith(false);
  });

  describe('in French', () => {
    afterEach(async () => {
      await act(() => i18next.changeLanguage('en'));
      localStorage.clear();
    });

    it('renders the briefing in French', async () => {
      await act(() => changeLanguage('fr'));
      renderWithProviders(<RouterProvider router={router} />);

      expect(
        await screen.findByRole('heading', {
          name: 'Votre entretien avec Sophie Martin',
        }),
      ).toBeInTheDocument();
      expect(screen.getByText(/Recruteuse/)).toBeInTheDocument();
    });
  });

  describe('transcriptions', () => {
    afterEach(() => {
      vi.mocked(useAudioPlayback).mockReturnValue(defaultAudioPlaybackReturn);
    });

    it('renders the user and AI turns from the latest transcript', async () => {
      vi.mocked(useAudioPlayback).mockReturnValue({
        ...defaultAudioPlaybackReturn,
        transcript: {
          transcription: 'I have five years of experience.',
          response: 'Great, tell me about a challenge you faced.',
        },
      });

      await enterRoom();
      await openTab('Transcript');

      expect(
        screen.getByText(/I have five years of experience\./i),
      ).toBeVisible();
      expect(
        screen.getByText(/Great, tell me about a challenge you faced\./i),
      ).toBeVisible();
    });
  });

  describe('mic gating while AI speaks', () => {
    // Restore the factory defaults so the surrounding suite keeps observing
    // isAiSpeaking=false / isCallActive=false (vi.clearAllMocks resets call
    // history but not the implementations declared in the vi.mock factory).
    afterEach(() => {
      vi.mocked(useAudioPlayback).mockReturnValue(defaultAudioPlaybackReturn);
      vi.mocked(useInterviewSession).mockReturnValue({
        isCallActive: false,
        inputUrl: '',
        interviewID: null,
        isQueued: false,
        queuePosition: 0,
        handleStreamToggle: mockHandleStreamToggle,
      });
    });

    // Force the call active + socket open so the mic would otherwise stream;
    // the AI speaking is then the only thing that can flip isActive to false.
    it('pauses mic streaming (isActive false) when AI is speaking', async () => {
      vi.mocked(useInterviewSession).mockReturnValue({
        isCallActive: true,
        inputUrl: '',
        interviewID: null,
        isQueued: false,
        queuePosition: 0,
        handleStreamToggle: mockHandleStreamToggle,
      });
      vi.mocked(useAudioPlayback).mockReturnValue({
        ...defaultAudioPlaybackReturn,
        isAiSpeaking: true,
      });

      await enterRoom();

      await screen.findByRole('button', { name: 'Leave' });

      const lastCall = vi.mocked(useAudioStreaming).mock.calls.at(-1);
      expect(lastCall?.[0].isActive).toBe(false);
      // Sanity: with the call active + socket open, the only thing forcing the
      // mic off here is the AI speaking, so this asserts the gate, not the setup.
      expect(lastCall?.[0].isActive).not.toBe(true);
    });
  });
});
