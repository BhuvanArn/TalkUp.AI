import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { useVideoStream } from './useVideoStream';

describe('useVideoStream', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('starts and stops the stream using navigator.mediaDevices.getUserMedia', async () => {
    const mockAudioTrack = { stop: vi.fn(), enabled: true } as any;
    const mockVideoTrack = { stop: vi.fn(), enabled: true } as any;
    const mockStream = {
      getTracks: () => [mockAudioTrack, mockVideoTrack],
      getAudioTracks: () => [mockAudioTrack],
      getVideoTracks: () => [mockVideoTrack],
      removeTrack: vi.fn(),
    } as any;

    // mock getUserMedia
    // @ts-ignore
    vi.stubGlobal('navigator', {
      mediaDevices: { getUserMedia: vi.fn().mockResolvedValue(mockStream) },
    });

    function TestComponent() {
      const { videoRef, isStreaming, toggleStream } = useVideoStream();

      return (
        <div>
          {/* eslint-disable-next-line jsx-a11y/media-has-caption */}
          <video ref={videoRef} data-testid="video" />
          <button onClick={() => toggleStream()}>
            {isStreaming ? 'stop' : 'start'}
          </button>
        </div>
      );
    }

    render(<TestComponent />);

    const button = screen.getByRole('button');

    // start stream
    await act(async () => {
      fireEvent.click(button);
      // wait microtask resolution
      await Promise.resolve();
    });

    expect(screen.getByTestId('video')).toBeDefined();
    // video ref should have srcObject set to mockStream
    // @ts-ignore
    expect((screen.getByTestId('video') as HTMLVideoElement).srcObject).toBe(
      mockStream,
    );

    // stop stream
    await act(async () => {
      fireEvent.click(button);
      await Promise.resolve();
    });

    // tracks.stop should have been called
    expect(mockAudioTrack.stop).toHaveBeenCalled();
    expect(mockVideoTrack.stop).toHaveBeenCalled();
  });

  it('opens the camera on mount when the simulation should start immediately', async () => {
    localStorage.clear();
    const mockStream = {
      getTracks: () => [],
      getAudioTracks: () => [],
      getVideoTracks: () => [],
      removeTrack: vi.fn(),
    };
    const getUserMedia = vi.fn().mockResolvedValue(mockStream);
    vi.stubGlobal('navigator', { mediaDevices: { getUserMedia } });

    function TestComponent() {
      const { videoRef } = useVideoStream({ autoStart: true });
      return (
        // eslint-disable-next-line jsx-a11y/media-has-caption
        <video ref={videoRef} data-testid="video" />
      );
    }

    await act(async () => {
      render(<TestComponent />);
      await Promise.resolve();
    });

    expect(getUserMedia).toHaveBeenCalledOnce();
  });

  it('leaves a stored interview for the resume path', async () => {
    localStorage.setItem('currentInterviewID', 'existing');
    const getUserMedia = vi.fn().mockResolvedValue({});
    vi.stubGlobal('navigator', { mediaDevices: { getUserMedia } });

    function TestComponent() {
      const { videoRef } = useVideoStream({ autoStart: true });
      return (
        // eslint-disable-next-line jsx-a11y/media-has-caption
        <video ref={videoRef} />
      );
    }

    render(<TestComponent />);

    expect(getUserMedia).not.toHaveBeenCalled();
    localStorage.clear();
  });
});
