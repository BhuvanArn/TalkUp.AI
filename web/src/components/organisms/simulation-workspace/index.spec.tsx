import { changeLanguage } from '@/i18n';
import { act, fireEvent, render, screen } from '@testing-library/react';
import i18next from 'i18next';
import toast from 'react-hot-toast';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { SimulationWorkspace } from './index';

vi.mock('react-hot-toast', () => ({
  default: { success: vi.fn(), error: vi.fn(), dismiss: vi.fn() },
}));

const mockHandleStreamToggle = vi.fn();
const transcriptHolder = vi.hoisted(() => ({ complete: true }));

// Stable objects: the effects under test only re-run when these change
// identity, so any extra run after a language switch would come from `t`.
const transcript = {
  transcription: 'I led the migration.',
  response: 'What was the hardest part?',
  transcriptionShownEarly: false,
};
const playbackHolder = vi.hoisted(() => ({
  transcript: null as null | {
    transcription: string;
    response: string;
    transcriptionShownEarly: boolean;
  },
  speechReveal: null as null | {
    id: number;
    segments: { text: string; startTime: number; duration: number }[];
  },
  candidateTurn: null as null | { id: number; text: string; merged?: boolean },
  liveReply: null as null | { id: number; text: string },
  isRecruiterThinking: false,
  isAiSpeaking: false,
}));
playbackHolder.transcript = transcript;
// As the server relays it: the AI's French text, JSON-encoded in `data`.
const errorPacket = {
  type: 'error',
  data: '{"type":"error","text":"Audio trop court. Parlez un peu plus longtemps."}',
};
const packetHolder = vi.hoisted(() => ({
  packet: null as null | Record<string, unknown>,
}));
packetHolder.packet = errorPacket;
/** The voice is one second into the interview. */
const getAudioTime = () => 1;
const analysis = { latest: null, aggregate: null, history: [] };

const blocker = vi.hoisted(() => ({
  status: 'idle',
  proceed: vi.fn(),
  reset: vi.fn(),
  options: null as null | {
    shouldBlockFn: (args: {
      current: { pathname: string };
      next: { pathname: string };
    }) => boolean;
    enableBeforeUnload: () => boolean;
  },
}));

vi.mock('@tanstack/react-router', () => ({
  useBlocker: (options: NonNullable<typeof blocker.options>) => {
    blocker.options = options;
    return blocker;
  },
}));

const callHolder = vi.hoisted(() => ({ isActive: false, readyState: 3 }));

const turnHolder = vi.hoisted(() => ({
  hasArrived: false,
  startedAt: null as number | null,
  connection: null as string | null,
  isFarewell: null as boolean | null,
  turn: 'candidate',
}));

const socket = vi.hoisted(() => ({
  reconnect: vi.fn(),
  props: null as null | {
    onOpen?: () => void;
    onClose?: (event: CloseEvent) => void;
    onError?: (event: Event) => void;
  },
}));

vi.mock('@/hooks/simulation', () => ({
  useTimeLeft: (startedAt: number | null) => {
    turnHolder.startedAt = startedAt;
    return 900;
  },
  useSimulationWebSocket: (props: NonNullable<typeof socket.props>) => {
    socket.props = props;
    return {
      sendMessage: vi.fn(),
      sendJsonMessage: vi.fn(),
      sendPing: vi.fn(),
      sendSessionStart: vi.fn(),
      lastMessage: null,
      lastJsonMessage: packetHolder.packet,
      readyState: callHolder.readyState,
      connect: vi.fn(),
      reconnect: socket.reconnect,
      disconnect: vi.fn(),
    };
  },
  useAudioPlayback: () => ({
    isAiSpeaking: playbackHolder.isAiSpeaking,
    simulationComplete: transcriptHolder.complete,
    isFarewell: true,
    transcript: playbackHolder.transcript,
    candidateTurn: playbackHolder.candidateTurn,
    liveReply: playbackHolder.liveReply,
    isRecruiterThinking: playbackHolder.isRecruiterThinking,
    speechTurn: null,
    speechReveal: playbackHolder.speechReveal,
    getAudioTime,
  }),
  useRecruiterAvatarCapability: () => ({
    mode: 'fallback',
    avatarUrl: '',
    fallbackReason: null,
  }),
  useAudioStreaming: () => ({
    isListening: false,
    isSpeaking: false,
    isRecording: false,
    packetsSent: 0,
    supportedMimeType: 'audio/webm',
    error: null,
  }),
  useInterviewSession: () => ({
    isCallActive: callHolder.isActive,
    isQueued: false,
    queuePosition: 0,
    inputUrl: '',
    interviewID: null,
    handleStreamToggle: mockHandleStreamToggle,
  }),
  useVerbalAnalysis: () => ({ analysis }),
  useInterviewTurn: (props: { connection: string; isFarewell: boolean }) => {
    turnHolder.connection = props.connection;
    turnHolder.isFarewell = props.isFarewell;
    return {
      turn: turnHolder.turn,
      hasArrived: turnHolder.hasArrived,
      isFloorOpen: turnHolder.hasArrived,
    };
  },
  useTurnResume: () => ({
    isAwaitingReply: false,
    isAnswering: false,
    isResuming: false,
    onUtteranceSent: () => {},
    onSpeechConfirmed: () => {},
    keepShortUtterance: () => false,
  }),
}));

const videoArea = vi.hoisted(() => ({
  onMediaError: () => {},
  onReconnect: () => {},
  onToggleCaptions: () => {},
  areCaptionsOn: false,
  caption: null as null | { said: string; unsaid: string },
  turn: null as string | null,
  turns: [] as (string | null)[],
}));

vi.mock('@/components/organisms/simulation-video-area', () => ({
  default: (props: {
    onMediaError: () => void;
    onReconnect: () => void;
    onToggleCaptions: () => void;
    areCaptionsOn: boolean;
    caption: null | { said: string; unsaid: string };
    turn: string | null;
  }) => {
    videoArea.onMediaError = props.onMediaError;
    videoArea.onReconnect = props.onReconnect;
    videoArea.onToggleCaptions = props.onToggleCaptions;
    videoArea.areCaptionsOn = props.areCaptionsOn;
    videoArea.caption = props.caption;
    videoArea.turn = props.turn;
    videoArea.turns.push(props.turn);
    return null;
  },
}));

vi.mock('@/components/molecules/notes-editor/notes-editor', () => ({
  default: () => null,
}));

const workspace = (call: { startedAt?: number; answers?: number } = {}) => (
  <SimulationWorkspace
    call={{
      applicationId: 'a1',
      personaId: 'sophie-martin',
      cameraOn: false,
      startedAt: null,
      phase: 'presentation',
      answers: 0,
      ...call,
    }}
    title="Interview"
    onExit={vi.fn()}
    onAbort={vi.fn()}
  />
);

const renderWorkspace = () => render(workspace());

describe('SimulationWorkspace', () => {
  afterEach(async () => {
    await act(() => i18next.changeLanguage('en'));
    localStorage.clear();
    vi.clearAllMocks();
    playbackHolder.transcript = transcript;
    playbackHolder.candidateTurn = null;
    playbackHolder.liveReply = null;
    playbackHolder.speechReveal = null;
    playbackHolder.isAiSpeaking = false;
  });

  it('starts the time left when the recruiter arrives (#320)', () => {
    turnHolder.hasArrived = false;
    const { rerender } = render(workspace());
    expect(turnHolder.startedAt).toBeNull();

    turnHolder.hasArrived = true;
    rerender(workspace());

    expect(turnHolder.startedAt).toEqual(expect.any(Number));
  });

  it.each([
    { answers: 0, isAiSpeaking: true, restarts: true },
    // The first answer reached the server, not its transcription back.
    { answers: 0, isAiSpeaking: false, restarts: false },
    { answers: 1, isAiSpeaking: true, restarts: false },
  ])(
    'starts the time again only with the greeting (#320): %o',
    ({ answers, isAiSpeaking, restarts }) => {
      playbackHolder.transcript = null;
      playbackHolder.isAiSpeaking = isAiSpeaking;
      turnHolder.hasArrived = true;

      render(workspace({ startedAt: 1, answers }));

      expect(turnHolder.startedAt !== 1).toBe(restarts);
    },
  );

  it('has no connection to wait for before the call begins (#320)', () => {
    callHolder.isActive = false;
    renderWorkspace();
    expect(turnHolder.connection).toBe('idle');
  });

  it('tells the turn line about the farewell (#320)', () => {
    renderWorkspace();
    expect(turnHolder.isFarewell).toBe(true);
  });

  it('gives the floor to nobody after the farewell (#320)', () => {
    transcriptHolder.complete = true;
    callHolder.isActive = true;
    videoArea.turns = [];
    renderWorkspace();

    expect(videoArea.turns).not.toHaveLength(0);
    expect(videoArea.turns.every((turn) => turn === null)).toBe(true);
    callHolder.isActive = false;
  });

  it('empties the turn line while the call is being closed (#320)', async () => {
    transcriptHolder.complete = false;
    blocker.status = 'blocked';
    callHolder.isActive = true;
    callHolder.readyState = 1;
    renderWorkspace();
    expect(turnHolder.connection).toBe('open');
    expect(videoArea.turn).toBe('candidate');

    // The server takes its time to end the interview.
    mockHandleStreamToggle.mockReturnValueOnce(new Promise(() => {}));
    await act(async () => {
      fireEvent.click(
        screen.getByRole('button', { name: 'Leave the interview' }),
      );
    });

    expect(videoArea.turn).toBeNull();
    callHolder.isActive = false;
    callHolder.readyState = 3;
    blocker.status = 'idle';
  });

  it('captions the sentence being said, then the question (#320)', () => {
    localStorage.setItem('talkup.simulation.captions', 'true');
    callHolder.isActive = true;
    transcriptHolder.complete = false;
    playbackHolder.transcript = null;
    playbackHolder.isAiSpeaking = true;
    playbackHolder.liveReply = { id: 1, text: 'Thank you. And then?' };
    playbackHolder.speechReveal = {
      id: 1,
      segments: [
        { text: 'Thank you.', startTime: 0, duration: 5 },
        { text: 'And then?', startTime: 5, duration: 5 },
      ],
    };
    const { rerender } = render(workspace());
    expect(videoArea.caption).toEqual({ said: 'Thank', unsaid: ' you.' });

    playbackHolder.isAiSpeaking = false;
    playbackHolder.speechReveal = null;
    rerender(workspace());
    expect(videoArea.caption).toEqual({ said: 'And then?', unsaid: '' });
    callHolder.isActive = false;
  });

  it('keeps the question for the captions, off until asked for (#320)', () => {
    const { unmount } = render(workspace());
    expect(videoArea.areCaptionsOn).toBe(false);

    act(() => videoArea.onToggleCaptions());
    expect(videoArea.areCaptionsOn).toBe(true);
    expect(videoArea.caption).toEqual({
      said: 'What was the hardest part?',
      unsaid: '',
    });
    unmount();

    // The next interview keeps the choice.
    render(workspace());
    expect(videoArea.areCaptionsOn).toBe(true);
  });

  it('grows the reply in one turn as its sentences arrive', () => {
    playbackHolder.transcript = null;
    playbackHolder.candidateTurn = { id: 1, text: 'I led the migration.' };
    playbackHolder.liveReply = { id: 1, text: 'Thank you.' };
    const { rerender } = render(workspace());

    expect(screen.getByText('Thank you.')).toBeInTheDocument();

    playbackHolder.liveReply = {
      id: 1,
      text: 'Thank you. What was the hardest part?',
    };
    rerender(workspace());
    // The sts_result that ends it adds nothing.
    playbackHolder.transcript = {
      ...transcript,
      response: '',
      transcriptionShownEarly: true,
    };
    rerender(workspace());

    expect(screen.queryByText('Thank you.')).not.toBeInTheDocument();
    expect(
      screen.getAllByText('Thank you. What was the hardest part?'),
    ).toHaveLength(1);
    expect(screen.getAllByText('I led the migration.')).toHaveLength(1);

    // The next reply is a new turn.
    playbackHolder.liveReply = { id: 2, text: 'Next question.' };
    rerender(workspace());
    expect(
      screen.getAllByText('Thank you. What was the hardest part?'),
    ).toHaveLength(1);
    expect(screen.getByText('Next question.')).toBeInTheDocument();
  });

  it('shows the candidate text before the reply, then the reply without repeating it', () => {
    playbackHolder.transcript = null;
    playbackHolder.candidateTurn = { id: 1, text: 'I led the migration.' };
    const { rerender } = render(workspace());

    expect(screen.getAllByText('I led the migration.')).toHaveLength(1);
    expect(
      screen.queryByText('What was the hardest part?'),
    ).not.toBeInTheDocument();

    playbackHolder.transcript = {
      ...transcript,
      transcriptionShownEarly: true,
    };
    rerender(workspace());

    expect(screen.getAllByText('I led the migration.')).toHaveLength(1);
    expect(screen.getAllByText('What was the hardest part?')).toHaveLength(1);
  });

  it('completes the text of an answer cut by a pause, counted once (#321)', () => {
    transcriptHolder.complete = false;
    playbackHolder.transcript = null;
    playbackHolder.candidateTurn = { id: 1, text: 'So what I did was' };
    const { rerender } = render(workspace());
    playbackHolder.candidateTurn = {
      id: 2,
      text: 'So what I did was migrate the billing.',
      merged: true,
    };
    rerender(workspace());

    expect(screen.queryByText('So what I did was')).not.toBeInTheDocument();
    expect(
      screen.getAllByText('So what I did was migrate the billing.'),
    ).toHaveLength(1);
    const saved = JSON.parse(
      localStorage.getItem('talkup.simulation.call') ?? '{}',
    ) as { answers?: number };
    expect(saved.answers).toBe(1);
    transcriptHolder.complete = true;
  });

  it('stops announcing a reply in the transcript once none came (#320)', () => {
    transcriptHolder.complete = false;
    callHolder.isActive = true;
    playbackHolder.isRecruiterThinking = true;
    const { rerender } = render(workspace());
    expect(screen.getByText('Preparing a reply…')).toBeInTheDocument();

    turnHolder.turn = 'stuck';
    rerender(workspace());

    expect(screen.queryByText('Preparing a reply…')).not.toBeInTheDocument();
    turnHolder.turn = 'candidate';
    playbackHolder.isRecruiterThinking = false;
    callHolder.isActive = false;
    transcriptHolder.complete = true;
  });

  it('counts an answer shown early once', () => {
    transcriptHolder.complete = false;
    playbackHolder.transcript = null;
    playbackHolder.candidateTurn = { id: 1, text: 'I led the migration.' };
    const { rerender } = render(workspace());
    playbackHolder.transcript = {
      ...transcript,
      transcriptionShownEarly: true,
    };
    rerender(workspace());

    const saved = JSON.parse(
      localStorage.getItem('talkup.simulation.call') ?? '{}',
    ) as { answers?: number };
    expect(saved.answers).toBe(1);
    transcriptHolder.complete = true;
  });

  it('does not replay the last turn or the toasts on a language switch', async () => {
    renderWorkspace();

    expect(screen.getAllByText('I led the migration.')).toHaveLength(1);
    expect(screen.getByText('You')).toBeInTheDocument();
    expect(toast.success).toHaveBeenCalledTimes(1);
    expect(toast.success).toHaveBeenCalledWith(
      'Interview finished. Thank you for taking part!',
    );
    expect(toast.error).toHaveBeenCalledTimes(1);
    expect(toast.error).toHaveBeenCalledWith(
      'Your answer was too short to be heard. Speak a little longer, then pause.',
    );
    expect(mockHandleStreamToggle).toHaveBeenCalledTimes(1);

    await act(() => changeLanguage('fr'));

    // The UI follows the new language…
    expect(screen.getByText('Vous')).toBeInTheDocument();
    expect(screen.getByText('Sophie Martin')).toBeInTheDocument();
    // …but the turn pair is not appended again and nothing fires twice.
    expect(screen.getAllByText('I led the migration.')).toHaveLength(1);
    expect(screen.getAllByText('What was the hardest part?')).toHaveLength(1);
    expect(toast.success).toHaveBeenCalledTimes(1);
    expect(toast.error).toHaveBeenCalledTimes(1);
    expect(mockHandleStreamToggle).toHaveBeenCalledTimes(1);
  });

  it('translates the end-of-interview toast in the active language', async () => {
    await act(() => changeLanguage('fr'));
    renderWorkspace();

    // The French value has a no-break space before "!", so compare with it.
    expect(toast.success).toHaveBeenCalledWith(
      i18next.t('app:simulations.toasts.interviewEnded'),
    );
    expect(toast.success).toHaveBeenCalledWith(
      expect.stringMatching(/^Entretien terminé\./),
    );
  });

  it('asks before a navigation leaves a live call, and ends it on leave', async () => {
    transcriptHolder.complete = false;
    blocker.status = 'blocked';
    renderWorkspace();

    const room = '/simulations';
    const blocks = (pathname: string) =>
      blocker.options?.shouldBlockFn({
        current: { pathname: room },
        next: { pathname },
      });
    expect(blocks('/applications')).toBe(true);
    expect(blocks(room)).toBe(false);
    expect(blocks('/login')).toBe(false);
    expect(blocker.options?.enableBeforeUnload()).toBe(true);

    fireEvent.click(screen.getByRole('button', { name: 'Keep going' }));
    expect(blocker.reset).toHaveBeenCalled();

    await act(async () => {
      fireEvent.click(
        screen.getByRole('button', { name: 'Leave the interview' }),
      );
    });
    expect(mockHandleStreamToggle).toHaveBeenCalledWith(false);
    expect(blocker.proceed).toHaveBeenCalled();
    expect(blocks('/applications')).toBe(false);
  });

  it('ends a resumed interview when the microphone fails', async () => {
    transcriptHolder.complete = false;
    blocker.status = 'idle';
    localStorage.setItem('currentInterviewID', 'i1');
    const onAbort = vi.fn();
    render(
      <SimulationWorkspace
        call={{
          applicationId: 'a1',
          personaId: 'sophie-martin',
          cameraOn: false,
          startedAt: null,
          phase: 'presentation',
          answers: 0,
          interviewId: 'i1',
        }}
        resume
        title="Interview"
        onExit={vi.fn()}
        onAbort={onAbort}
      />,
    );

    await act(async () => videoArea.onMediaError());

    expect(mockHandleStreamToggle).toHaveBeenCalledWith(false);
    expect(onAbort).toHaveBeenCalledOnce();
  });

  describe('errors from the interview socket', () => {
    it('shows a known server error in the active language, not its text', async () => {
      await act(() => changeLanguage('fr'));
      renderWorkspace();

      expect(toast.error).toHaveBeenCalledWith(
        i18next.t('app:simulations.errors.audioTooShort'),
      );
      expect(toast.error).toHaveBeenCalledWith(
        expect.stringMatching(/^Votre réponse était trop courte/),
      );
    });

    it('leaves a lost connection to the turn line, without a toast (#320)', () => {
      callHolder.isActive = true;
      transcriptHolder.complete = false;
      renderWorkspace();
      vi.mocked(toast.error).mockClear();

      act(() => socket.props?.onError?.(new Event('error')));
      act(() =>
        socket.props?.onClose?.(new CloseEvent('close', { code: 1006 })),
      );
      expect(turnHolder.connection).toBe('retrying');

      act(() => socket.props?.onOpen?.());
      expect(turnHolder.connection).toBe('opening');
      expect(toast.error).not.toHaveBeenCalled();
      callHolder.isActive = false;
    });

    it('opens the call again on demand (#320)', () => {
      callHolder.isActive = true;
      transcriptHolder.complete = false;
      renderWorkspace();
      act(() =>
        socket.props?.onClose?.(new CloseEvent('close', { code: 1000 })),
      );
      expect(turnHolder.connection).toBe('closed');

      act(() => videoArea.onReconnect());

      expect(socket.reconnect).toHaveBeenCalledOnce();
      expect(turnHolder.connection).toBe('opening');
      callHolder.isActive = false;
    });

    it('logs an unknown error packet without its ids', async () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      packetHolder.packet = {
        type: 'error',
        stream_id: 'int-secret',
        key: 'secret-key',
        data: 'something odd',
      };
      render(workspace({ startedAt: 1, answers: 1 }));
      expect(toast.error).toHaveBeenCalledWith(
        i18next.t('app:simulations.errors.unknown'),
      );
      expect(warn).toHaveBeenCalledWith('Unknown simulation error packet', {
        type: 'error',
        code: undefined,
        texts: ['something odd'],
      });
      expect(JSON.stringify(warn.mock.calls)).not.toMatch(/secret/);
      packetHolder.packet = errorPacket;
      warn.mockRestore();
    });

    it('does not ask for an answer again before the recruiter came (#320)', () => {
      transcriptHolder.complete = false;
      turnHolder.hasArrived = false;
      packetHolder.packet = {
        type: 'error',
        data: '{"type":"error","error":"Read timeout"}',
      };
      const { unmount } = renderWorkspace();
      expect(toast.error).not.toHaveBeenCalled();
      unmount();

      render(workspace({ startedAt: 1, answers: 1 }));
      expect(toast.error).toHaveBeenCalledWith(
        i18next.t('app:simulations.errors.timeout'),
      );
      packetHolder.packet = errorPacket;
    });

    it('raises no toast when the server closes the call, which is over', () => {
      transcriptHolder.complete = false;
      renderWorkspace();
      vi.mocked(toast.error).mockClear();

      act(() =>
        socket.props?.onClose?.(new CloseEvent('close', { code: 1000 })),
      );
      expect(toast.error).not.toHaveBeenCalled();
      expect(turnHolder.connection).toBe('closed');
    });
  });
});
