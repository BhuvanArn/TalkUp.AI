import { render, screen } from '@testing-library/react';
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

vi.mock('../../../hooks/streams/useStreamControls', () => ({
  useStreamControls: vi.fn(() => ({
    isMicActive: true,
    isSpeakerActive: true,
    isCameraActive: true,
    toggleMic: vi.fn(),
    toggleSpeaker: vi.fn(),
    toggleCamera: vi.fn(),
  })),
}));

vi.mock('../../../hooks/streams/useAudioAnalyzer', () => ({
  useAudioAnalyzer: vi.fn(() => ({
    isSpeaking: false,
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

  describe('while the recruiter prepares a reply', () => {
    it('shows the wait at the top of the video and announces it', () => {
      render(
        <SimulationVideoArea
          isRecruiterThinking
          recruiterName="Sophie Martin"
        />,
      );

      expect(screen.getByText('Preparing a reply…')).toBeInTheDocument();
      expect(screen.getByRole('status')).toHaveTextContent(
        'Sophie Martin is preparing a reply',
      );
    });

    it('leaves the wait to the open transcript, still announced', () => {
      render(
        <SimulationVideoArea
          isRecruiterThinking
          recruiterName="Sophie Martin"
          openTab="transcript"
        />,
      );

      expect(screen.queryByText('Preparing a reply…')).not.toBeInTheDocument();
      expect(screen.getByRole('status')).toHaveTextContent(
        'Sophie Martin is preparing a reply',
      );
    });

    it('leaves the corner to a reply still playing', () => {
      render(
        <SimulationVideoArea
          isAiSpeaking
          isRecruiterThinking
          recruiterName="Sophie Martin"
        />,
      );

      expect(screen.queryByText('Preparing a reply…')).not.toBeInTheDocument();
    });

    it('shows and announces nothing once the reply is in', () => {
      render(<SimulationVideoArea recruiterName="Sophie Martin" />);

      expect(screen.queryByText('Preparing a reply…')).not.toBeInTheDocument();
      expect(screen.getByRole('status')).toBeEmptyDOMElement();
    });
  });
});
