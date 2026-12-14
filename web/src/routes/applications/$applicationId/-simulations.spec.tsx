import { AuthProvider } from '@/contexts/AuthContext';
import {
  useAudioPlayback,
  useAudioStreaming,
  useInterviewSession,
} from '@/hooks/simulation';
import { changeLanguage } from '@/i18n';
import { useApplications } from '@/services/applications/hooks';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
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

vi.mock('@/services/applications/hooks', () => ({
  useApplications: vi.fn(),
}));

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
}));

vi.mock('@/components/organisms/simulation-video-area', () => ({
  default: ({
    onToggleRef,
    onStreamToggle,
  }: {
    onToggleRef?: (toggleFn: (() => void) | null) => void;
    onStreamToggle?: (streaming: boolean) => void;
  }) => {
    // Simulate providing the toggle function via ref
    if (onToggleRef) {
      onToggleRef(() => {
        // Mock toggle function
        if (onStreamToggle) {
          onStreamToggle(true);
        }
      });
    }
    return (
      <button
        onClick={() => onStreamToggle?.(true)}
        aria-label="Start new call"
      >
        Start Stream
      </button>
    );
  },
}));

const rootRoute = createRootRoute();
const route = SimulationsRoute.update({
  id: '/applications/$applicationId/simulations',
  path: '/applications/$applicationId/simulations',
  getParentRoute: () => rootRoute,
} as any);

const router = createRouter({
  routeTree: rootRoute.addChildren([route]),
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

const startSimulation = async (recruiter = /Sophie Martin/i) => {
  renderWithProviders(<RouterProvider router={router} />);
  fireEvent.click(await screen.findByRole('radio', { name: recruiter }));
  fireEvent.click(
    screen.getByRole('button', { name: /start the simulation/i }),
  );
  await screen.findByRole('heading', { name: /WebSocket Connection/i });
};

/**
 * Test suite for an application's simulation page: the recruiter choice, then
 * the shared SimulationWorkspace.
 */
describe('Application simulations', () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    // The debug panel is gated behind VITE_SHOW_WS_DEBUG; enable it so the
    // panel-rendering assertions below have something to find.
    vi.stubEnv('VITE_SHOW_WS_DEBUG', 'true');
    vi.mocked(useApplications).mockReturnValue({
      data: [],
      isLoading: false,
    } as unknown as ReturnType<typeof useApplications>);
    router.history.push('/applications/app-1/simulations');

    await act(async () => {
      await router.load();
    });
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('shows the recruiter page first and starts only after a choice', async () => {
    renderWithProviders(<RouterProvider router={router} />);

    const start = await screen.findByRole('button', {
      name: /start the simulation/i,
    });
    expect(start).toBeDisabled();
    expect(
      screen.queryByRole('heading', { name: /WebSocket Connection/i }),
    ).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('radio', { name: /Louis Moreau/i }));
    expect(start).toBeEnabled();
    fireEvent.click(start);

    expect(
      await screen.findByRole('heading', { name: /WebSocket Connection/i }),
    ).toBeInTheDocument();
    expect(screen.getAllByText(/Louis Moreau/i).length).toBeGreaterThan(0);
  });

  it('starts the session for the application in the URL', async () => {
    await startSimulation();

    expect(useInterviewSession).toHaveBeenLastCalledWith(
      expect.objectContaining({
        applicationId: 'app-1',
        personaId: 'sophie-martin',
      }),
    );
  });

  it('renders the WebSocket connection panel', async () => {
    await startSimulation();
    expect(
      await screen.findByRole('heading', { name: /WebSocket Connection/i }),
    ).toBeInTheDocument();
    expect(screen.getByText(/Socket URL/i)).toBeInTheDocument();
  });

  it('renders WebSocket control buttons', async () => {
    await startSimulation();
    expect(
      await screen.findByRole('button', { name: /Send Message/i }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: /Send JSON Message/i }),
    ).toBeInTheDocument();
  });

  it('renders the recruiter info box and the verbal analysis panel in sidebar', async () => {
    await startSimulation();
    expect(
      (await screen.findAllByText(/Sophie Martin/i)).length,
    ).toBeGreaterThan(0);
    // The old "Real time advice" info box was replaced by the verbal-analysis
    // panel, which shows its "Verbal analysis" placeholder until the first turn.
    expect(screen.getByText(/Verbal analysis/i)).toBeInTheDocument();
    expect(
      screen.getAllByText(/Non-technical recruiter/).length,
    ).toBeGreaterThan(0);
  });

  describe('in French', () => {
    afterEach(async () => {
      await act(() => i18next.changeLanguage('en'));
      localStorage.clear();
    });

    it('renders the workspace and the verbal analysis panel in French', async () => {
      await startSimulation();
      await act(() => changeLanguage('fr'));

      expect(
        await screen.findByText(
          i18next.t('app:simulations.applicationDescription'),
        ),
      ).toBeInTheDocument();
      expect(screen.getByText('Analyse verbale')).toBeInTheDocument();
      expect(screen.getAllByText(/Recruteuse/).length).toBeGreaterThan(0);
    });
  });

  it('calls handleStreamToggle when stream is toggled on', async () => {
    await startSimulation();

    const toggleButton = screen.getByRole('button', { name: /start/i });
    fireEvent.click(toggleButton);

    await waitFor(() => {
      expect(mockHandleStreamToggle).toHaveBeenCalledWith(true);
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

      await startSimulation();

      expect(
        await screen.findByText(/I have five years of experience\./i),
      ).toBeInTheDocument();
      expect(
        screen.getByText(/Great, tell me about a challenge you faced\./i),
      ).toBeInTheDocument();
    });

    it('does not render the old static placeholder transcript', async () => {
      await startSimulation();

      expect(
        screen.queryByText(/Let's start the interview/i),
      ).not.toBeInTheDocument();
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

      await startSimulation();

      const lastCall = vi.mocked(useAudioStreaming).mock.calls.at(-1);
      expect(lastCall?.[0].isActive).toBe(false);
      // Sanity: with the call active + socket open, the only thing forcing the
      // mic off here is the AI speaking, so this asserts the gate, not the setup.
      expect(lastCall?.[0].isActive).not.toBe(true);
    });
  });
});
