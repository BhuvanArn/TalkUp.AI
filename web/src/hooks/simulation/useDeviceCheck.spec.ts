import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { useDeviceCheck } from './useDeviceCheck';

describe('useDeviceCheck camera', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('opens one stream on a double click', async () => {
    const stop = vi.fn();
    let open: (stream: unknown) => void = () => {};
    const getUserMedia = vi.fn(
      () =>
        new Promise((resolve) => {
          open = resolve;
        }),
    );
    vi.stubGlobal('navigator', { mediaDevices: { getUserMedia } });
    const { result, unmount } = renderHook(() => useDeviceCheck());

    await act(async () => {
      void result.current.toggleCamera();
      void result.current.toggleCamera();
      open({ getTracks: () => [{ stop }] });
    });

    expect(getUserMedia).toHaveBeenCalledOnce();
    unmount();
    expect(stop).toHaveBeenCalledOnce();
  });
});

class FakeTrack extends EventTarget {
  stop = vi.fn();
  constructor(
    readonly id: string,
    readonly label: string,
  ) {
    super();
  }
  getSettings() {
    return { deviceId: this.id };
  }
}

const NAMES: Record<string, string> = {
  default: 'Default - Laptop',
  laptop: 'Laptop',
  headset: 'Headset',
};

function setup({
  devices = ['default', 'communications', 'laptop', 'headset'],
  permission = 'granted' as PermissionState,
} = {}) {
  const tracks: FakeTrack[] = [];
  const mediaDevices = Object.assign(new EventTarget(), {
    list: devices,
    enumerateDevices: vi.fn(async () =>
      mediaDevices.list.map((deviceId) => ({
        kind: 'audioinput',
        deviceId,
        label: NAMES[deviceId] ?? deviceId,
      })),
    ),
    getUserMedia: vi.fn(
      async ({ audio }: { audio: MediaTrackConstraints }): Promise<unknown> => {
        const wanted = audio.deviceId as { exact?: string } | undefined;
        const id = wanted?.exact ?? 'default';
        const track = new FakeTrack(id, NAMES[id]);
        tracks.push(track);
        return { getTracks: () => [track], getAudioTracks: () => [track] };
      },
    ),
  });
  const status = { state: permission, onchange: null };
  vi.stubGlobal('navigator', {
    mediaDevices,
    permissions: { query: vi.fn(async () => status) },
  });
  return { mediaDevices, tracks, status };
}

const flush = () => act(async () => {});

describe('useDeviceCheck microphone', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    localStorage.clear();
  });

  it('lists the microphones without the "communications" alias', async () => {
    setup();
    const { result } = renderHook(() => useDeviceCheck());
    await waitFor(() =>
      expect(result.current.mics.map(({ id }) => id)).toEqual([
        'default',
        'laptop',
        'headset',
      ]),
    );
    expect(result.current.mic).toEqual({
      id: 'default',
      label: 'Default - Laptop',
    });
  });

  it('counts a single microphone and its alias as one', async () => {
    setup({ devices: ['default', 'laptop'] });
    const { result } = renderHook(() => useDeviceCheck());
    await waitFor(() =>
      expect(result.current.mics).toEqual([{ id: 'laptop', label: 'Laptop' }]),
    );
  });

  it('switches, stops the first one and remembers the choice', async () => {
    const { tracks } = setup();
    const { result } = renderHook(() => useDeviceCheck());
    await waitFor(() => expect(result.current.micState).toBe('granted'));

    await act(() => result.current.chooseMic('headset'));

    expect(result.current.mic?.id).toBe('headset');
    expect(tracks[0].stop).toHaveBeenCalled();
    expect(tracks[1].stop).not.toHaveBeenCalled();
    expect(localStorage.getItem('talkup.mic')).toBe('headset');

    await act(() => result.current.chooseMic('default'));
    expect(localStorage.getItem('talkup.mic')).toBeNull();
  });

  it('opens on the microphone picked last time', async () => {
    localStorage.setItem('talkup.mic', 'headset');
    const { mediaDevices } = setup();
    const { result } = renderHook(() => useDeviceCheck());
    await waitFor(() => expect(result.current.mic?.id).toBe('headset'));
    expect(mediaDevices.getUserMedia).toHaveBeenCalledWith({
      audio: { deviceId: { exact: 'headset' } },
    });
  });

  it('keeps the current one, and says so, when the other cannot open', async () => {
    const { mediaDevices, tracks } = setup();
    const { result } = renderHook(() => useDeviceCheck());
    await waitFor(() => expect(result.current.micState).toBe('granted'));

    mediaDevices.getUserMedia.mockRejectedValueOnce(
      new Error('NotReadableError'),
    );
    await act(() => result.current.chooseMic('headset'));

    expect(result.current.micSwitchFailed).toBe(true);
    expect(result.current.micState).toBe('granted');
    expect(result.current.mic?.id).toBe('default');
    expect(tracks[0].stop).not.toHaveBeenCalled();
    expect(localStorage.getItem('talkup.mic')).toBeNull();
  });

  it('keeps the last choice when an earlier one opens after it', async () => {
    const { mediaDevices } = setup();
    const { result } = renderHook(() => useDeviceCheck());
    await waitFor(() => expect(result.current.micState).toBe('granted'));

    const slowTrack = new FakeTrack('laptop', 'Laptop');
    let openSlow: (stream: unknown) => void = () => {};
    mediaDevices.getUserMedia.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          openSlow = resolve;
        }),
    );
    await act(async () => {
      const slow = result.current.chooseMic('laptop');
      await result.current.chooseMic('headset');
      openSlow({
        getTracks: () => [slowTrack],
        getAudioTracks: () => [slowTrack],
      });
      await slow;
    });

    expect(result.current.mic?.id).toBe('headset');
    expect(slowTrack.stop).toHaveBeenCalled();
    expect(localStorage.getItem('talkup.mic')).toBe('headset');
  });

  it('follows a microphone being plugged in', async () => {
    const { mediaDevices } = setup({ devices: ['default', 'laptop'] });
    const { result } = renderHook(() => useDeviceCheck());
    await waitFor(() => expect(result.current.mics).toHaveLength(1));

    mediaDevices.list = ['default', 'laptop', 'headset'];
    act(() => {
      mediaDevices.dispatchEvent(new Event('devicechange'));
    });
    await waitFor(() => expect(result.current.mics).toHaveLength(3));
  });

  it('goes on with another one when it is unplugged', async () => {
    const { mediaDevices, tracks } = setup();
    const { result } = renderHook(() => useDeviceCheck());
    await waitFor(() => expect(result.current.micState).toBe('granted'));

    tracks[0].dispatchEvent(new Event('ended'));
    await waitFor(() =>
      expect(mediaDevices.getUserMedia).toHaveBeenCalledTimes(2),
    );
    await waitFor(() => expect(result.current.micState).toBe('granted'));
  });

  it('does not ask again when the access is taken back', async () => {
    const { mediaDevices, tracks, status } = setup();
    const { result } = renderHook(() => useDeviceCheck());
    await waitFor(() => expect(result.current.micState).toBe('granted'));

    status.state = 'prompt';
    tracks[0].dispatchEvent(new Event('ended'));
    await flush();

    expect(result.current.micState).toBe('prompt');
    expect(mediaDevices.getUserMedia).toHaveBeenCalledOnce();
  });
});
