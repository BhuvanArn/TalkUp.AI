import { act, renderHook } from '@testing-library/react';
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
