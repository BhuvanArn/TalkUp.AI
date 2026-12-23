import {
  loadRecruiterAvatar3D,
  preloadAvatar,
} from '@/components/organisms/recruiter-avatar/avatar-loader';
import { detectWebGLSupport } from '@/utils/webgl';
import { renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useAvatarPreload } from './useAvatarPreload';

vi.mock('@/components/organisms/recruiter-avatar/avatar-loader', () => ({
  loadRecruiterAvatar3D: vi.fn(),
  preloadAvatar: vi.fn(),
}));
vi.mock('@/utils/webgl', () => ({ detectWebGLSupport: vi.fn() }));

describe('useAvatarPreload', () => {
  const drop = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(preloadAvatar).mockReturnValue(drop);
    vi.mocked(loadRecruiterAvatar3D).mockRejectedValue(new Error('offline'));
    vi.mocked(detectWebGLSupport).mockReturnValue({
      supported: true,
      reason: 'supported',
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('follows the recruiter, and drops the one left', () => {
    const { rerender, unmount } = renderHook(
      ({ url }: { url: string | null }) => useAvatarPreload(url),
      { initialProps: { url: null as string | null } },
    );
    expect(preloadAvatar).not.toHaveBeenCalled();

    rerender({ url: '/a.glb' });
    expect(preloadAvatar).toHaveBeenLastCalledWith('/a.glb');
    expect(drop).not.toHaveBeenCalled();

    rerender({ url: '/b.glb' });
    expect(drop).toHaveBeenCalledOnce();
    expect(preloadAvatar).toHaveBeenLastCalledWith('/b.glb');

    unmount();
    expect(drop).toHaveBeenCalledTimes(2);
  });

  it('downloads nothing without 3D, or when data is counted', () => {
    vi.mocked(detectWebGLSupport).mockReturnValue({
      supported: false,
      reason: 'webgl-unavailable',
    });
    renderHook(() => useAvatarPreload('/a.glb'));

    vi.mocked(detectWebGLSupport).mockReturnValue({
      supported: true,
      reason: 'supported',
    });
    vi.stubGlobal('navigator', { connection: { saveData: true } });
    renderHook(() => useAvatarPreload('/a.glb'));

    expect(preloadAvatar).not.toHaveBeenCalled();
    expect(loadRecruiterAvatar3D).not.toHaveBeenCalled();
  });
});
