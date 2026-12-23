import { render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';

import RecruiterAvatarPanel from './index';

vi.mock('./recruiter-avatar-3d', () => {
  throw new Error('offline');
});

it('shows the picture when the 3D engine cannot be downloaded', async () => {
  const onFallbackRequest = vi.fn();
  render(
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
    />,
  );

  expect(await screen.findByRole('img')).toHaveAttribute('src', '/sophie.webp');
  expect(onFallbackRequest).toHaveBeenCalledWith(
    'recruiter.fallback.loadFailed',
  );
});
