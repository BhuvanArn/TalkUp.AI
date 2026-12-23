import {
  loadRecruiterAvatar3D,
  preloadAvatar,
} from '@/components/organisms/recruiter-avatar/avatar-loader';
import { detectWebGLSupport } from '@/utils/webgl';
import { useEffect } from 'react';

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
    void loadRecruiterAvatar3D().catch(() => {});
    return preloadAvatar(modelUrl);
  }, [modelUrl]);
}
