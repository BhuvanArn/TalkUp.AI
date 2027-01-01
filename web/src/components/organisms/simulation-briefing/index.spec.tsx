import { setCheckedMic } from '@/utils/simulation/micPreference';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import SimulationBriefing from './index';
import { MicLevel } from './mic-check';

vi.mock('@/hooks/streams/useAudioAnalyzer', () => ({
  useAudioAnalyzer: () => sound,
}));

const sound = { isSpeaking: true, audioLevel: 20 };

const stop = vi.fn();
const track = {
  stop,
  label: 'Laptop microphone',
  getSettings: () => ({ deviceId: 'laptop' }),
  addEventListener: vi.fn(),
  removeEventListener: vi.fn(),
};
const stream = {
  id: 'stream',
  getTracks: () => [track],
  getAudioTracks: () => [track],
} as unknown as MediaStream;

function stubDevices(
  getUserMedia: ReturnType<typeof vi.fn>,
  permission?: { state: PermissionState; onchange: (() => void) | null },
  mics: { deviceId: string; label: string }[] = [],
) {
  vi.stubGlobal('navigator', {
    mediaDevices: {
      getUserMedia,
      enumerateDevices: vi
        .fn()
        .mockResolvedValue(mics.map((mic) => ({ ...mic, kind: 'audioinput' }))),
    },
    permissions: permission
      ? { query: vi.fn().mockResolvedValue(permission) }
      : undefined,
  });
}

function renderBriefing(onStart = vi.fn()) {
  return render(
    <SimulationBriefing
      personaId="sophie-martin"
      jobLabel="SRE at Datadog"
      onStart={onStart}
      onChangeRecruiter={vi.fn()}
    />,
  );
}

const start = () => screen.getByRole('button', { name: 'Start the interview' });
const click = async (name: string) => {
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name }));
  });
};

describe('SimulationBriefing', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.clearAllMocks();
    vi.useRealTimers();
    localStorage.clear();
    setCheckedMic(null);
    sound.isSpeaking = true;
  });

  it('keeps the start button disabled until the microphone is allowed', async () => {
    stubDevices(vi.fn().mockResolvedValue(stream));
    const onStart = vi.fn();
    const view = renderBriefing(onStart);
    expect(screen.getByText('SRE at Datadog · about 15 min')).toBeVisible();
    expect(screen.getByText(/in the room’s Prep tab/)).toBeVisible();
    expect(start()).toBeDisabled();

    await click('Allow the microphone');

    expect(screen.getByText('Allowed')).toBeInTheDocument();
    expect(
      screen.getByRole('meter', { name: 'Microphone level' }),
    ).toHaveAttribute('aria-valuenow', '8');
    fireEvent.click(start());
    expect(onStart).toHaveBeenCalledWith({ cameraOn: false });

    view.unmount();
    expect(stop).toHaveBeenCalled();
  });

  it.each([
    ['NotAllowedError', 'Access blocked', /Click the padlock/],
    ['NotFoundError', 'No microphone', /No usable microphone/],
  ])('explains a %s and lets try again', async (name, badge, text) => {
    const getUserMedia = vi
      .fn()
      .mockRejectedValueOnce({ name })
      .mockResolvedValue(stream);
    stubDevices(getUserMedia);
    renderBriefing();

    await click('Allow the microphone');
    expect(screen.getByText(badge)).toBeInTheDocument();
    expect(screen.getByText(text)).toBeInTheDocument();
    expect(start()).toBeDisabled();

    await click('Try again');
    expect(start()).toBeEnabled();
  });

  it('shows an access already given, and follows a change of it', async () => {
    const permission = {
      state: 'granted' as PermissionState,
      onchange: null as (() => void) | null,
    };
    stubDevices(vi.fn().mockResolvedValue(stream), permission);
    renderBriefing();

    expect(await screen.findByText('Allowed')).toBeInTheDocument();

    permission.state = 'denied';
    act(() => permission.onchange?.());
    expect(screen.getByText('Access blocked')).toBeInTheDocument();
    expect(start()).toBeDisabled();
  });

  it('turns the camera on and off, and says when it cannot', async () => {
    const getUserMedia = vi.fn().mockResolvedValue(stream);
    stubDevices(getUserMedia);
    const onStart = vi.fn();
    renderBriefing(onStart);

    await click('Turn the camera on');
    expect(screen.getByLabelText('Preview of your camera')).toBeInTheDocument();
    await click('Allow the microphone');
    fireEvent.click(start());
    expect(onStart).toHaveBeenCalledWith({ cameraOn: true });

    await click('Turn the camera off');
    expect(
      screen.queryByLabelText('Preview of your camera'),
    ).not.toBeInTheDocument();

    getUserMedia.mockRejectedValueOnce(new Error('NotAllowedError'));
    await click('Turn the camera on');
    expect(screen.getByRole('alert')).toHaveTextContent(
      'You can do the interview without it.',
    );
  });

  it('names the only microphone, and offers no choice', async () => {
    stubDevices(vi.fn().mockResolvedValue(stream), undefined, [
      { deviceId: 'laptop', label: 'Laptop microphone' },
    ]);
    renderBriefing();
    await click('Allow the microphone');

    expect(
      screen.getByText('Microphone in use: Laptop microphone'),
    ).toBeVisible();
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
  });

  it('switches to another microphone, or says it could not', async () => {
    const getUserMedia = vi.fn().mockResolvedValue(stream);
    stubDevices(getUserMedia, undefined, [
      { deviceId: 'laptop', label: 'Laptop microphone' },
      { deviceId: 'headset', label: '' },
    ]);
    renderBriefing();
    await click('Allow the microphone');

    const select = screen.getByRole('combobox', { name: 'Microphone in use' });
    expect(select).toHaveValue('laptop');
    expect(
      screen.getByRole('option', { name: 'Microphone 2' }),
    ).toBeInTheDocument();

    getUserMedia.mockRejectedValueOnce(new Error('NotReadableError'));
    await act(async () => {
      fireEvent.change(select, { target: { value: 'headset' } });
    });

    expect(getUserMedia).toHaveBeenLastCalledWith({
      audio: { deviceId: { exact: 'headset' } },
    });
    expect(screen.getByRole('alert')).toHaveTextContent(
      'This microphone could not be opened.',
    );
    expect(select).toHaveValue('laptop');
    expect(start()).toBeEnabled();
  });

  it('says once it hears the candidate', async () => {
    vi.useFakeTimers();
    stubDevices(vi.fn().mockResolvedValue(stream));
    renderBriefing();
    await click('Allow the microphone');
    expect(screen.getByRole('status')).toHaveTextContent('Say something');

    act(() => vi.advanceTimersByTime(300));
    expect(screen.getByRole('status')).toHaveTextContent('We hear you well.');
    act(() => vi.advanceTimersByTime(20_000));
    expect(screen.getByRole('status')).toHaveTextContent('We hear you well.');
  });

  it('forgets what it heard when the microphone closes', () => {
    vi.useFakeTimers();
    const onHearingChange = vi.fn();
    const view = render(
      <MicLevel stream={stream} onHearingChange={onHearingChange} />,
    );
    act(() => vi.advanceTimersByTime(300));
    expect(onHearingChange).toHaveBeenLastCalledWith('heard');

    // Else the next one shows as heard until its own meter says otherwise.
    view.unmount();
    expect(onHearingChange).toHaveBeenLastCalledWith('waiting');
  });

  it('says what to check after a silence, without blocking the start', async () => {
    vi.useFakeTimers();
    sound.isSpeaking = false;
    stubDevices(vi.fn().mockResolvedValue(stream));
    renderBriefing();
    await click('Allow the microphone');

    act(() => vi.advanceTimersByTime(6_000));
    expect(screen.getByRole('status')).toHaveTextContent(
      'We cannot hear you. Say a few words, and check that the microphone is not muted.',
    );
    expect(start()).toBeEnabled();
  });
});
