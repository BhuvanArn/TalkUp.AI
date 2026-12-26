import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import SimulationVideoArea from './index';

vi.mock('@/components/organisms/recruiter-avatar', () => ({
  default: ({
    isAiSpeaking,
    isAwaitingAiResponse,
  }: {
    isAiSpeaking: boolean;
    isAwaitingAiResponse: boolean;
  }) => (
    <div data-testid="recruiter-avatar-panel">
      {isAiSpeaking ? <span>Speaking…</span> : null}
      {isAwaitingAiResponse ? <span>Thinking…</span> : null}
    </div>
  ),
}));

// The avatar badge only renders while the video stream is live, so mock
// the stream hooks to report an active stream and provide the refs/handlers the
// component expects.
vi.mock('../../../hooks/streams/useVideoStream', () => ({
  useVideoStream: vi.fn(() => ({
    videoRef: { current: null },
    isStreaming: true,
  })),
}));

const mic = vi.hoisted(() => ({
  active: true,
  isSpeaking: false,
  toggle: vi.fn(),
}));

vi.mock('../../../hooks/streams/useStreamControls', () => ({
  useStreamControls: vi.fn(() => ({
    isMicActive: mic.active,
    isSpeakerActive: true,
    isCameraActive: true,
    toggleMic: mic.toggle,
    toggleSpeaker: vi.fn(),
    toggleCamera: vi.fn(),
  })),
}));

vi.mock('../../../hooks/streams/useAudioAnalyzer', () => ({
  useAudioAnalyzer: vi.fn(() => ({
    isSpeaking: mic.isSpeaking,
    audioLevel: 0,
  })),
}));

describe('SimulationVideoArea', () => {
  it('shows the Speaking… indicator while the AI is speaking', () => {
    render(<SimulationVideoArea isAiSpeaking={true} />);

    expect(screen.getByText('Speaking…')).toBeInTheDocument();
  });

  it('hides the Speaking… indicator when the AI is not speaking', () => {
    render(<SimulationVideoArea isAiSpeaking={false} />);

    expect(screen.queryByText('Speaking…')).not.toBeInTheDocument();
  });

  it('shows the Thinking… indicator while awaiting an AI response', () => {
    render(
      <SimulationVideoArea isAiSpeaking={false} isAwaitingAiResponse={true} />,
    );

    expect(screen.getByText('Thinking…')).toBeInTheDocument();
  });

  it('says whose turn it is, with the recruiter’s first name', () => {
    render(
      <SimulationVideoArea turn="preparing" recruiterName="Sophie Martin" />,
    );

    expect(screen.getByRole('status')).toHaveTextContent(
      'Sophie is preparing a reply',
    );
  });

  it('turns the microphone on from the line, and moves the focus to its button', () => {
    mic.active = false;
    render(
      <SimulationVideoArea turn="candidate" recruiterName="Sophie Martin" />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Turn it on' }));

    expect(mic.toggle).toHaveBeenCalledOnce();
    expect(
      screen.getByRole('button', { name: 'Unmute microphone' }),
    ).toHaveFocus();
    mic.active = true;
  });

  it('resumes from the line, and moves the focus to the microphone (#320)', () => {
    const onReconnect = vi.fn();
    render(
      <SimulationVideoArea turn="disconnected" onReconnect={onReconnect} />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Reconnect' }));

    expect(onReconnect).toHaveBeenCalledOnce();
    expect(
      screen.getByRole('button', { name: 'Mute microphone' }),
    ).toHaveFocus();
  });

  it('shows the recruiter’s sentence only while captions are on (#320)', () => {
    const onToggleCaptions = vi.fn();
    const caption = { said: 'Pourquoi', unsaid: ' ce poste ?' };
    const { rerender } = render(
      <SimulationVideoArea
        caption={caption}
        onToggleCaptions={onToggleCaptions}
      />,
    );
    const button = screen.getByRole('button', { name: 'Captions' });
    expect(button).toHaveAttribute('aria-pressed', 'false');
    expect(screen.queryByTestId('simulation-caption')).not.toBeInTheDocument();

    fireEvent.click(button);
    expect(onToggleCaptions).toHaveBeenCalledOnce();

    rerender(<SimulationVideoArea caption={caption} areCaptionsOn />);
    expect(button).toHaveAttribute('aria-pressed', 'true');
    const line = screen.getByTestId('simulation-caption');
    expect(line).toHaveAttribute('lang', 'fr');
    expect(screen.getByText('ce poste ?')).toHaveClass('invisible');
  });

  it('hides the captions button where the open panel lies over it', () => {
    const { rerender } = render(<SimulationVideoArea />);
    const button = screen.getByRole('button', { name: 'Captions' });
    expect(button).not.toHaveClass('max-lg:invisible');

    rerender(<SimulationVideoArea openTab="notes" />);
    expect(button).toHaveClass('max-lg:invisible');
  });

  it('has no captions button under the connection screen', () => {
    render(<SimulationVideoArea overlay={<p>Connecting</p>} />);
    expect(
      screen.queryByRole('button', { name: 'Captions' }),
    ).not.toBeInTheDocument();
  });

  it('frames the self-view with the voice only while the app listens (#320)', () => {
    mic.isSpeaking = true;
    const { rerender } = render(<SimulationVideoArea turn="recruiter" />);
    const selfView = screen.getByLabelText('Your camera').parentElement;
    expect(selfView).not.toHaveClass('border-success');

    rerender(<SimulationVideoArea turn="candidate" isFloorOpen />);
    expect(selfView).toHaveClass('border-success');
    mic.isSpeaking = false;
  });

  it('announces nothing until the call is live', () => {
    render(<SimulationVideoArea recruiterName="Sophie Martin" />);

    expect(screen.queryByText(/Sophie is/)).not.toBeInTheDocument();
  });
});
