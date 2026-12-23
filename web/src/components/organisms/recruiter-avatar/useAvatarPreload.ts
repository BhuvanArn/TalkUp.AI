import { detectWebGLSupport } from '@/utils/webgl';
import { useEffect } from 'react';

import { preloadAvatar } from './avatar-loader';

function savesData(): boolean {
  const { connection } = navigator as Navigator & {
    connection?: { saveData?: boolean };
  };
  return connection?.saveData === true;
}

/**
 * Downloads the recruiter's 3D model (5 to 14 MB) and its engine while the
 * candidate reads the briefing, so the room opens on a recruiter already there.
 * Only a head start: the room downloads whatever is missing.
 */
export function useAvatarPreload(modelUrl: string | null) {
  useEffect(() => {
    if (!modelUrl || savesData() || !detectWebGLSupport().supported) return;
    void import('./recruiter-avatar-3d').catch(() => {});
    return preloadAvatar(modelUrl);
  }, [modelUrl]);
}
