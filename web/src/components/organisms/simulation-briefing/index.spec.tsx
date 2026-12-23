import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import SimulationBriefing from './index';

vi.mock('@/hooks/streams/useAudioAnalyzer', () => ({
  useAudioAnalyzer: () => ({ isSpeaking: true, audioLevel: 20 }),
}));

const stop = vi.fn();
const stream = { getTracks: () => [{ stop }] } as unknown as MediaStream;

function stubDevices(
  getUserMedia: ReturnType<typeof vi.fn>,
  permission?: { state: PermissionState; onchange: (() => void) | null },
) {
  vi.stubGlobal('navigator', {
    mediaDevices: { getUserMedia },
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
});
