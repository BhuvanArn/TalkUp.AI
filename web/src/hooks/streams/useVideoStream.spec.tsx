import {
  act,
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

  it('attaches the stream to the video and stops it on unmount', async () => {
    const tracks = [{ stop: vi.fn() }, { stop: vi.fn() }];
    const stream = {
      getTracks: () => tracks,
      getAudioTracks: () => [],
      getVideoTracks: () => [],
    };
    vi.stubGlobal('navigator', {
      mediaDevices: { getUserMedia: vi.fn().mockResolvedValue(stream) },
    });

    function TestComponent() {
      const { videoRef } = useVideoStream({ autoStart: true });
      // eslint-disable-next-line jsx-a11y/media-has-caption
      return <video ref={videoRef} data-testid="video" />;
    }

    const { unmount } = render(<TestComponent />);
    await waitFor(() =>
      expect((screen.getByTestId('video') as HTMLVideoElement).srcObject).toBe(
        stream,
      ),
    );

    unmount();
    tracks.forEach((track) => expect(track.stop).toHaveBeenCalled());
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

  it('opens the microphone picked in the briefing', async () => {
    localStorage.setItem('talkup.mic', 'headset');
    const getUserMedia = vi.fn().mockResolvedValue({
      getTracks: () => [],
      getAudioTracks: () => [],
      getVideoTracks: () => [],
    });
    vi.stubGlobal('navigator', { mediaDevices: { getUserMedia } });

    const { result } = renderHook(() =>
      useVideoStream({ autoStart: true, shouldStartWithCamera: false }),
    );

    await waitFor(() => expect(result.current.isStreaming).toBe(true));
    expect(getUserMedia).toHaveBeenCalledWith({
      audio: expect.objectContaining({ deviceId: { exact: 'headset' } }),
    });
    localStorage.removeItem('talkup.mic');
  });

  it.each(['NotAllowedError', 'NotReadableError'])(
    'keeps the picked microphone when the camera fails (%s)',
    async (name) => {
      localStorage.setItem('talkup.mic', 'headset');
      const stream = {
        getTracks: () => [],
        getAudioTracks: () => [],
        getVideoTracks: () => [],
      };
      const getUserMedia = vi
        .fn()
        .mockRejectedValueOnce(new DOMException('camera', name))
        .mockResolvedValue(stream);
      vi.stubGlobal('navigator', { mediaDevices: { getUserMedia } });

      const { result } = renderHook(() => useVideoStream({ autoStart: true }));

      await waitFor(() => expect(result.current.isStreaming).toBe(true));
      expect(getUserMedia).toHaveBeenCalledTimes(2);
      expect(getUserMedia).toHaveBeenLastCalledWith({
        audio: expect.objectContaining({ deviceId: { exact: 'headset' } }),
      });
      localStorage.removeItem('talkup.mic');
    },
  );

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
