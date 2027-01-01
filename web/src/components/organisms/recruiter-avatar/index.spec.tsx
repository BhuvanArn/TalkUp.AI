import { render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';

import RecruiterAvatarPanel from './index';

it('shows the picture when the 3D engine fails, and tries again next time', async () => {
  vi.doMock('./recruiter-avatar-3d', () => {
    throw new Error('offline');
  });
  const onFallbackRequest = vi.fn();
  const panel = (
    <RecruiterAvatarPanel
      active
      isAiSpeaking={false}
      isAwaitingAiResponse={false}
      speechTurn={null}
      recruiterName="Sophie Martin"
      portraitUrl="/sophie.webp"
      avatarUrl="/sophie.glb"
      avatarMode="3d"
      capabilityFallbackReason={null}
      onFallbackRequest={onFallbackRequest}
    />
  );
  const first = render(panel);

  expect(await screen.findByRole('img')).toHaveAttribute('src', '/sophie.webp');
  expect(onFallbackRequest).toHaveBeenCalledWith(
    'recruiter.fallback.loadFailed',
  );
  first.unmount();

  vi.doMock('./recruiter-avatar-3d', () => ({
    RecruiterAvatar3D: () => <p>In 3D</p>,
  }));
  render(panel);
  expect(await screen.findByText('In 3D')).toBeInTheDocument();
  expect(onFallbackRequest).toHaveBeenCalledOnce();
});
