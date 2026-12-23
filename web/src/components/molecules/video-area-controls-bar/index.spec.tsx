import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import VideoAreaControlsBar from './index';

describe('VideoAreaControlsBar', () => {
  const props = {
    isMicActive: true,
    isSpeakerActive: true,
    isCameraActive: true,
    toggleMic: vi.fn(),
    toggleSpeaker: vi.fn(),
    toggleCamera: vi.fn(),
    openTab: null,
    panelId: 'panel',
    onTogglePanel: vi.fn(),
    onLeave: vi.fn(),
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('names every control after what it does next', () => {
    render(<VideoAreaControlsBar {...props} />);

    for (const name of [
      'Mute microphone',
      'Turn off camera',
      'Mute speaker',
      'Transcript',
      'Notes',
      'Prep',
      'Leave',
    ]) {
      expect(screen.getByRole('button', { name })).toBeInTheDocument();
    }
  });

  it('calls the handler of the control that is clicked', () => {
    render(
      <VideoAreaControlsBar
        {...props}
        isMicActive={false}
        isSpeakerActive={false}
        isCameraActive={false}
      />,
    );
    const click = (name: string) =>
      fireEvent.click(screen.getByRole('button', { name }));

    click('Unmute microphone');
    expect(props.toggleMic).toHaveBeenCalled();
    click('Turn on camera');
    expect(props.toggleCamera).toHaveBeenCalled();
    click('Unmute speaker');
    expect(props.toggleSpeaker).toHaveBeenCalled();
    click('Notes');
    expect(props.onTogglePanel).toHaveBeenCalledWith('notes');
    click('Prep');
    expect(props.onTogglePanel).toHaveBeenCalledWith('cheatSheet');
    click('Leave');
    expect(props.onLeave).toHaveBeenCalled();
  });

  it('says which panel tab is open', () => {
    render(<VideoAreaControlsBar {...props} openTab="transcript" />);

    expect(screen.getByRole('button', { name: 'Transcript' })).toHaveAttribute(
      'aria-expanded',
      'true',
    );
    expect(screen.getByRole('button', { name: 'Notes' })).toHaveAttribute(
      'aria-expanded',
      'false',
    );
  });
});
