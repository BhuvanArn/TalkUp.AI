import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  openPreferredMic,
  readMicPreference,
  saveMicPreference,
  setCheckedMic,
} from './micPreference';

const audio = { echoCancellation: true };

describe('micPreference', () => {
  const getUserMedia = vi.fn();

  beforeEach(() => {
    getUserMedia.mockReset().mockResolvedValue('stream');
    vi.stubGlobal('navigator', { mediaDevices: { getUserMedia } });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    localStorage.clear();
    setCheckedMic(null);
  });

  it('opens the default microphone until one is picked', async () => {
    await openPreferredMic({ video: true, audio });
    expect(getUserMedia).toHaveBeenLastCalledWith({ video: true, audio });

    saveMicPreference('headset');
    await openPreferredMic({ video: true, audio });
    // `exact`: Chrome opens the default one when given an `ideal`.
    expect(getUserMedia).toHaveBeenLastCalledWith({
      video: true,
      audio: { echoCancellation: true, deviceId: { exact: 'headset' } },
    });

    saveMicPreference(null);
    expect(readMicPreference()).toBeNull();
  });

  it('opens the default one when the picked one is gone, and keeps the pick', async () => {
    saveMicPreference('headset');
    getUserMedia.mockRejectedValueOnce({ name: 'OverconstrainedError' });

    await expect(openPreferredMic({ audio })).resolves.toBe('stream');
    expect(getUserMedia).toHaveBeenLastCalledWith({ audio });
    expect(readMicPreference()).toBe('headset');
  });

  it('prefers the microphone just checked to the kept one', async () => {
    saveMicPreference('headset');
    setCheckedMic('laptop');
    await openPreferredMic({ audio });
    expect(getUserMedia).toHaveBeenLastCalledWith({
      audio: { ...audio, deviceId: { exact: 'laptop' } },
    });

    // Checked, but its id is hidden: it was the default one.
    setCheckedMic('');
    await openPreferredMic({ audio });
    expect(getUserMedia).toHaveBeenLastCalledWith({ audio });
  });

  it('tries the kept one when the one just picked cannot open', async () => {
    saveMicPreference('laptop');
    setCheckedMic('headset');
    getUserMedia.mockRejectedValueOnce({ name: 'NotReadableError' });

    await expect(openPreferredMic({ audio })).resolves.toBe('stream');
    expect(getUserMedia).toHaveBeenLastCalledWith({
      audio: { ...audio, deviceId: { exact: 'laptop' } },
    });
  });

  it('does not give the microphone up for a camera that fails', async () => {
    saveMicPreference('headset');
    getUserMedia.mockRejectedValueOnce({ name: 'NotReadableError' });

    await expect(openPreferredMic({ video: true, audio })).rejects.toEqual({
      name: 'NotReadableError',
    });
    expect(getUserMedia).toHaveBeenCalledOnce();
  });

  it('does not ask twice when the access is refused', async () => {
    saveMicPreference('headset');
    getUserMedia.mockRejectedValue({ name: 'NotAllowedError' });

    await expect(openPreferredMic({ audio })).rejects.toEqual({
      name: 'NotAllowedError',
    });
    expect(getUserMedia).toHaveBeenCalledOnce();
  });

  it('does without a blocked storage', async () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });

    expect(() => saveMicPreference('headset')).not.toThrow();
    await openPreferredMic({ audio });
    expect(getUserMedia).toHaveBeenCalledWith({ audio });
  });
});
