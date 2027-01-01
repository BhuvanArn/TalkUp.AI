import { useAvatarPreload } from '@/components/organisms/recruiter-avatar/useAvatarPreload';
import { AuthProvider } from '@/contexts/AuthContext';
import {
  useAudioPlayback,
  useAudioStreaming,
  useInterviewSession,
  useInterviewTurn,
} from '@/hooks/simulation';
import { changeLanguage } from '@/i18n';
import { useApplications } from '@/services/applications/hooks';
import { getUserNotes } from '@/services/notes/http';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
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
import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';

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
  useApplications: vi.fn(() => ({ data: undefined })),
  useRoadmap: vi.fn(() => ({ data: undefined })),
}));

vi.mock('@/services/notes/http', () => ({
  getUserNotes: vi.fn(async () => []),
  createNote: vi.fn(),
  updateNote: vi.fn(),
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
  isFarewell: false,
  stopPlayback: vi.fn(),
  error: null,
  transcript: null,
  candidateTurn: null,
  liveReply: null,
  isRecruiterThinking: false,
  speechTurn: null,
  phase: null,
  setAvatarSpeaking: vi.fn(),
  replaySpeechTurnDirect: vi.fn(),
  speechReveal: null,
  getAudioTime: () => null,
};

vi.mock('@/components/organisms/recruiter-avatar/useAvatarPreload', () => ({
  useAvatarPreload: vi.fn(),
}));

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
  useInterviewTurn: vi.fn(() => ({
    turn: 'candidate',
    hasArrived: true,
    isFloorOpen: true,
  })),
  useTurnResume: vi.fn(() => ({
    isAwaitingReply: false,
    isAnswering: false,
    isResuming: false,
    onUtteranceSent: vi.fn(),
    onSpeechConfirmed: vi.fn(),
    keepShortUtterance: vi.fn(() => false),
  })),
  useDeviceCheck: vi.fn(() => ({
    micState: 'granted',
    micStream: null,
    mics: [],
    mic: null,
    micSwitchFailed: false,
    requestMic: vi.fn(),
    chooseMic: vi.fn(),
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

const PATH = '/applications/$applicationId/simulations';

const rootRoute = createRootRoute();
const route = SimulationsRoute.update({
  id: PATH,
  path: PATH,
  getParentRoute: () => rootRoute,
} as any);
// Where the room sends the candidate once the interview is over.
const analytics = createRoute({
  getParentRoute: () => rootRoute,
  path: '/applications/$applicationId/analytics',
});

const router = createRouter({
  routeTree: rootRoute.addChildren([route, analytics]),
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
 * An application's simulation page: recruiter choice, briefing, room, exit.
 */
describe('Simulation flow', () => {
  // The page is code split: compiling it can outlast a hook on a busy machine.
  beforeAll(async () => {
    const page = SimulationsRoute.options.component as {
      preload?: () => Promise<unknown>;
    };
    await page.preload?.();
  }, 60_000);

  beforeEach(async () => {
    vi.clearAllMocks();
    // The debug panel is gated behind VITE_SHOW_WS_DEBUG; enable it so the
    // panel-rendering assertions below have something to find.
    vi.stubEnv('VITE_SHOW_WS_DEBUG', 'true');
    router.history.push('/applications/a1/simulations');

    await act(async () => {
      await router.load();
    });
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  /** From the recruiter page to the briefing. */
  const openBriefing = async () => {
    renderWithProviders(<RouterProvider router={router} />);
    fireEvent.click(
      await screen.findByRole('radio', { name: /Sophie Martin/i }),
    );
    fireEvent.click(
      screen.getByRole('button', { name: /use this recruiter/i }),
    );
  };

  /** From the briefing into the room. */
  const enterRoom = async () => {
    await openBriefing();
    fireEvent.click(
      await screen.findByRole('button', { name: 'Start the interview' }),
    );
  };

  const openTab = async (name: string) => {
    fireEvent.click(await screen.findByRole('button', { name: 'Transcript' }));
    fireEvent.click(screen.getByRole('tab', { name }));
  };

  it('shows the recruiter page first, then the briefing', async () => {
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
    expect(
      screen.getByRole('link', { name: 'Back to the application' }),
    ).toHaveAttribute('href', '/applications/a1/roadmap');
  });

  it('names the job in the room once the application is known', async () => {
    vi.mocked(useApplications).mockReturnValue({
      data: [{ applicationId: 'a1', jobTitle: 'SRE', companyName: 'Datadog' }],
    } as unknown as ReturnType<typeof useApplications>);

    await enterRoom();

    expect(
      await screen.findByRole('heading', { level: 1, name: /SRE.*Datadog/ }),
    ).toBeInTheDocument();
    vi.mocked(useApplications).mockReturnValue({
      data: undefined,
    } as ReturnType<typeof useApplications>);
  });

  it("downloads the recruiter's model from the briefing on, room included", async () => {
    const lastModel = () =>
      vi.mocked(useAvatarPreload).mock.lastCall?.[0] ?? null;
    await openBriefing();
    expect(lastModel()).toContain('recruiter-professional.glb');

    fireEvent.click(
      await screen.findByRole('button', { name: 'Start the interview' }),
    );
    await screen.findByRole('button', { name: 'Transcript' });
    expect(lastModel()).toContain('recruiter-professional.glb');
  });

  it('does not start the call before the button of the briefing', async () => {
    await openBriefing();

    await screen.findByRole('button', { name: 'Start the interview' });
    expect(useInterviewSession).not.toHaveBeenCalled();
    expect(mockHandleStreamToggle).not.toHaveBeenCalled();
  });

  it('opens each step at its top, both ways', async () => {
    renderWithProviders(
      <main>
        <RouterProvider router={router} />
      </main>,
    );
    const main = screen.getByRole('main');
    const confirm = await screen.findByRole('button', {
      name: /use this recruiter/i,
    });

    main.scrollTop = 400;
    fireEvent.click(screen.getByRole('radio', { name: /Marc Bernard/i }));
    expect(main.scrollTop).toBe(400);
    fireEvent.click(confirm);
    const change = await screen.findByRole('button', {
      name: 'Change recruiter',
    });
    expect(main.scrollTop).toBe(0);

    main.scrollTop = 400;
    fireEvent.click(change);
    await screen.findByRole('radio', { name: /Marc Bernard/i });
    expect(main.scrollTop).toBe(0);
  });

  it('goes back to the recruiter page from the briefing', async () => {
    await openBriefing();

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

  it('starts the session for the application in the URL', async () => {
    await enterRoom();

    expect(useInterviewSession).toHaveBeenLastCalledWith(
      expect.objectContaining({
        applicationId: 'a1',
        personaId: 'sophie-martin',
      }),
    );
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

  it('shows the notes prepared in the Prep tab, not the one of this call', async () => {
    vi.mocked(useInterviewSession).mockReturnValue({
      isCallActive: false,
      interviewID: 'now',
      handleStreamToggle: mockHandleStreamToggle,
    } as unknown as ReturnType<typeof useInterviewSession>);
    const note = (id: string, interview_id: string | null) => ({
      note_id: id,
      title: id,
      content: `<p>Content of ${id}</p>`,
      interview_id,
      application_id: 'a1',
      created_at: '2026-12-01T10:00:00Z',
      updated_at: '2026-12-01T10:00:00Z',
    });
    vi.mocked(getUserNotes).mockImplementation(async (params) =>
      params?.applicationId === 'a1'
        ? ([
            note('prepared', null),
            note('past', 'old'),
            note('current', 'now'),
          ] as Awaited<ReturnType<typeof getUserNotes>>)
        : [],
    );

    await enterRoom();
    await openTab('Notes');
    expect(getUserNotes).not.toHaveBeenCalledWith({ applicationId: 'a1' });

    fireEvent.click(screen.getByRole('tab', { name: 'Prep' }));
    expect(await screen.findByText('Content of prepared')).toBeVisible();
    expect(screen.getByText('Content of past')).toBeInTheDocument();
    expect(screen.queryByText('Content of current')).not.toBeInTheDocument();

    vi.mocked(getUserNotes).mockResolvedValue([]);
    vi.mocked(useInterviewSession).mockReturnValue({
      isCallActive: false,
      inputUrl: '',
      handleStreamToggle: mockHandleStreamToggle,
    } as unknown as ReturnType<typeof useInterviewSession>);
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

  it('ends the interview and opens its analysis on leaving', async () => {
    await enterRoom();
    fireEvent.click(await screen.findByRole('button', { name: 'Leave' }));
    fireEvent.click(
      screen.getByRole('button', { name: 'Leave and see the analysis' }),
    );

    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/applications/a1/analytics');
    });
    expect(mockHandleStreamToggle).toHaveBeenCalledWith(false);
  });

  describe('in French', () => {
    afterEach(async () => {
      await act(() => i18next.changeLanguage('en'));
      localStorage.clear();
    });

    it('renders the briefing in French', async () => {
      await act(() => changeLanguage('fr'));
      renderWithProviders(<RouterProvider router={router} />);
      fireEvent.click(
        await screen.findByRole('radio', { name: /Sophie Martin/i }),
      );
      fireEvent.click(
        screen.getByRole('button', { name: /choisir ce recruteur/i }),
      );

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
          transcriptionShownEarly: false,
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

  describe('mic gating', () => {
    // Restore the factory defaults so the surrounding suite keeps observing
    // isAiSpeaking=false / isCallActive=false (vi.clearAllMocks resets call
    // history but not the implementations declared in the vi.mock factory).
    afterEach(() => {
      vi.mocked(useAudioPlayback).mockReturnValue(defaultAudioPlaybackReturn);
      vi.mocked(useInterviewTurn).mockReturnValue({
        turn: 'candidate',
        hasArrived: true,
        isFloorOpen: true,
      });
      vi.mocked(useInterviewSession).mockReturnValue({
        isCallActive: false,
        inputUrl: '',
        interviewID: null,
        isQueued: false,
        queuePosition: 0,
        handleStreamToggle: mockHandleStreamToggle,
      });
    });

    const micIsOpen = async () => {
      vi.mocked(useInterviewSession).mockReturnValue({
        isCallActive: true,
        inputUrl: '',
        interviewID: null,
        isQueued: false,
        queuePosition: 0,
        handleStreamToggle: mockHandleStreamToggle,
      });
      await enterRoom();
      await screen.findByRole('button', { name: 'Leave' });
      return vi.mocked(useAudioStreaming).mock.calls.at(-1)?.[0].isActive;
    };

    it('listens on the candidate’s turn', async () => {
      expect(await micIsOpen()).toBe(true);
    });

    // useInterviewTurn.spec says when the floor is open.
    it('does not listen while the floor is closed (#320)', async () => {
      vi.mocked(useInterviewTurn).mockReturnValue({
        turn: 'recruiter',
        hasArrived: true,
        isFloorOpen: false,
      });

      expect(await micIsOpen()).toBe(false);
    });
  });
});
