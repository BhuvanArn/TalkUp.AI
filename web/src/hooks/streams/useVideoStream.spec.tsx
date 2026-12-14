import {
  act,
  fireEvent,
  render,
  renderHook,
  screen,
  waitFor,
} from '@testing-library/react';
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

  it('keeps the microphone when the camera is refused', async () => {
    const stream = {
      getTracks: () => [],
      getAudioTracks: () => [],
      getVideoTracks: () => [],
    };
    const getUserMedia = vi
      .fn()
      .mockRejectedValueOnce(new Error('NotAllowedError'))
      .mockResolvedValue(stream);
    vi.stubGlobal('navigator', { mediaDevices: { getUserMedia } });

    const { result } = renderHook(() => useVideoStream({ autoStart: true }));

    await waitFor(() => expect(result.current.isStreaming).toBe(true));
    expect(getUserMedia).toHaveBeenLastCalledWith({
      audio: expect.any(Object),
    });
  });

  it('asks for the microphone alone when the camera is not wanted', async () => {
    const getUserMedia = vi.fn().mockResolvedValue({ getTracks: () => [] });
    vi.stubGlobal('navigator', { mediaDevices: { getUserMedia } });

    renderHook(() =>
      useVideoStream({ autoStart: true, shouldStartWithCamera: false }),
    );

    await waitFor(() => expect(getUserMedia).toHaveBeenCalledOnce());
    expect(getUserMedia).toHaveBeenCalledWith({ audio: expect.any(Object) });
  });

  it('reports a microphone that cannot be opened', async () => {
    const getUserMedia = vi.fn().mockRejectedValue(new Error('NotFoundError'));
    vi.stubGlobal('navigator', { mediaDevices: { getUserMedia } });
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const onError = vi.fn();

    renderHook(() => useVideoStream({ autoStart: true, onError }));

    await waitFor(() => expect(onError).toHaveBeenCalledOnce());
  });
});
