import {
  openPreferredMic,
  setCheckedMic,
} from '@/utils/simulation/micPreference';
import { act, renderHook, waitFor } from '@testing-library/react';
import { StrictMode } from 'react';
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
  readyState = 'live';
  constructor(
    readonly id: string,
    readonly label: string,
  ) {
    super();
  }
  getSettings() {
    return { deviceId: this.id };
  }
  unplug() {
    this.readyState = 'ended';
    this.dispatchEvent(new Event('ended'));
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
    setCheckedMic(null);
  });

  /** The microphone the room opens after the briefing. */
  const openRoomMic = async () => {
    const stream = await openPreferredMic({ audio: {} });
    return stream.getAudioTracks()[0].getSettings().deviceId;
  };

  /** Makes the next `getUserMedia` wait until told to open or fail. */
  function holdNext({ mediaDevices }: ReturnType<typeof setup>, id: string) {
    const track = new FakeTrack(id, NAMES[id]);
    let open = () => {};
    let fail = () => {};
    mediaDevices.getUserMedia.mockImplementationOnce(
      () =>
        new Promise((resolve, reject) => {
          open = () =>
            resolve({
              getTracks: () => [track],
              getAudioTracks: () => [track],
            });
          fail = () => reject(new Error('NotReadableError'));
        }),
    );
    return { track, open: () => open(), fail: () => fail() };
  }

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

  it('gives the room the microphone it checked, not the one that came back', async () => {
    localStorage.setItem('talkup.mic', 'headset');
    const { mediaDevices, tracks } = setup();
    const { result, unmount } = renderHook(() => useDeviceCheck());
    await waitFor(() => expect(result.current.mic?.id).toBe('headset'));

    mediaDevices.getUserMedia.mockRejectedValueOnce(
      new DOMException('gone', 'OverconstrainedError'),
    );
    tracks[0].unplug();
    await waitFor(() => expect(result.current.mic?.id).toBe('default'));

    unmount();
    expect(await openRoomMic()).toBe('default');

    // Kept for the next interviews.
    const next = renderHook(() => useDeviceCheck());
    await waitFor(() => expect(next.result.current.mic?.id).toBe('headset'));
  });

  it('keeps a choice made just before the interview starts', async () => {
    const devices = setup();
    const { result, unmount } = renderHook(() => useDeviceCheck());
    await waitFor(() => expect(result.current.micState).toBe('granted'));

    const slow = holdNext(devices, 'headset');
    let chosen: Promise<void> | undefined;
    act(() => {
      chosen = result.current.chooseMic('headset');
    });
    unmount();
    expect(await openRoomMic()).toBe('headset');

    slow.open();
    await chosen;
    expect(slow.track.stop).toHaveBeenCalled();
    expect(localStorage.getItem('talkup.mic')).toBe('headset');
  });

  it('goes back to the microphone in use for the room when a choice fails', async () => {
    const { mediaDevices } = setup();
    const { result } = renderHook(() => useDeviceCheck());
    await act(() => result.current.chooseMic('laptop'));

    mediaDevices.getUserMedia.mockRejectedValueOnce(
      new Error('NotReadableError'),
    );
    await act(() => result.current.chooseMic('headset'));
    expect(await openRoomMic()).toBe('laptop');
  });

  it.each([
    ['open', 'headset'],
    ['fail', 'default'],
  ] as const)(
    'survives the old microphone unplugged during a switch (%s)',
    async (outcome, expected) => {
      const devices = setup();
      const { result } = renderHook(() => useDeviceCheck());
      await waitFor(() => expect(result.current.micState).toBe('granted'));

      const slow = holdNext(devices, 'headset');
      await act(async () => {
        const chosen = result.current.chooseMic('headset');
        devices.tracks[0].unplug();
        await Promise.resolve();
        slow[outcome]();
        await chosen;
      });

      await waitFor(() => expect(result.current.mic?.id).toBe(expected));
      expect(result.current.micState).toBe('granted');
      expect(result.current.micStream?.getAudioTracks()[0].readyState).toBe(
        'live',
      );
    },
  );

  it('says the access is blocked when it is refused for good', async () => {
    const { mediaDevices, tracks, status } = setup();
    const { result } = renderHook(() => useDeviceCheck());
    await waitFor(() => expect(result.current.micState).toBe('granted'));

    status.state = 'denied';
    tracks[0].unplug();
    await flush();

    expect(result.current.micState).toBe('denied');
    expect(mediaDevices.getUserMedia).toHaveBeenCalledOnce();
  });

  it('works when the browser cannot list the microphones', async () => {
    const { mediaDevices } = setup();
    mediaDevices.enumerateDevices.mockRejectedValue(new Error('blocked'));
    const { result } = renderHook(() => useDeviceCheck());
    await waitFor(() => expect(result.current.mic?.id).toBe('default'));
    expect(result.current.mics).toEqual([]);
  });

  it('leaves nothing open under StrictMode, or once the page is left', async () => {
    const { tracks } = setup();
    const { result, unmount } = renderHook(() => useDeviceCheck(), {
      wrapper: StrictMode,
    });
    await waitFor(() => expect(result.current.micState).toBe('granted'));
    expect(tracks.filter(({ stop }) => !stop.mock.calls.length)).toHaveLength(
      1,
    );

    unmount();
    expect(tracks.filter(({ stop }) => !stop.mock.calls.length)).toEqual([]);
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
