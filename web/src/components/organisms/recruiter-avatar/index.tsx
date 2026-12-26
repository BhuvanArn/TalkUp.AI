import {
  type ComponentType,
  Suspense,
  lazy,
  useCallback,
  useEffect,
  useState,
} from 'react';
import { useTranslation } from 'react-i18next';

import RecruiterAvatarFallback from './recruiter-avatar-fallback';
import RecruiterAvatarLoading from './recruiter-avatar-loading';
import type {
  RecruiterAvatar3DProps,
  RecruiterAvatarPanelProps,
  RecruiterFallbackReasonKey,
} from './types';

/** Stands in for the 3D panel when its code could not be downloaded. */
function RecruiterAvatar3DMissing({ onLoadError }: RecruiterAvatar3DProps) {
  useEffect(() => onLoadError('recruiter.fallback.loadFailed'), [onLoadError]);
  return null;
}

const lazyRecruiterAvatar3D = () =>
  lazy<ComponentType<RecruiterAvatar3DProps>>(() =>
    import('./recruiter-avatar-3d').then(
      (module) => ({ default: module.RecruiterAvatar3D }),
      // The interview goes on with the picture.
      () => ({ default: RecruiterAvatar3DMissing }),
    ),
  );

/**
 * Chooses between the interactive 3D avatar and a static fallback image.
 */
export function RecruiterAvatarPanel({
  active,
  isAiSpeaking,
  isAwaitingAiResponse,
  speechTurn,
  recruiterName,
  recruiterRole,
  portraitUrl,
  avatarUrl,
  avatarTuning,
  avatarMode,
  capabilityFallbackReason,
  onFallbackRequest,
}: RecruiterAvatarPanelProps) {
  const { t } = useTranslation('app');
  // One per interview: React keeps the result, a failure included.
  const [RecruiterAvatar3D] = useState(lazyRecruiterAvatar3D);
  const [runtimeFallback, setRuntimeFallback] =
    useState<RecruiterFallbackReasonKey | null>(null);

  const handleRuntimeFallback = useCallback(
    (reasonKey: RecruiterFallbackReasonKey) => {
      setRuntimeFallback(reasonKey);
      onFallbackRequest(reasonKey);
    },
    [onFallbackRequest],
  );

  const wants3d = avatarMode === '3d' || avatarMode === 'loading';
  const use3d = wants3d && !runtimeFallback;

  if (avatarMode === 'loading' && !runtimeFallback) {
    return (
      <RecruiterAvatarLoading
        recruiterName={recruiterName}
        recruiterRole={recruiterRole}
      />
    );
  }

  if (!use3d) {
    return (
      <RecruiterAvatarFallback
        isAiSpeaking={isAiSpeaking}
        recruiterName={recruiterName}
        recruiterRole={recruiterRole}
        portraitUrl={portraitUrl}
        fallbackReason={
          runtimeFallback ? t(runtimeFallback) : capabilityFallbackReason
        }
      />
    );
  }

  return (
    <Suspense
      fallback={
        <RecruiterAvatarLoading
          recruiterName={recruiterName}
          recruiterRole={recruiterRole}
        />
      }
    >
      <RecruiterAvatar3D
        active={active}
        avatarUrl={avatarUrl}
        avatarTuning={avatarTuning}
        recruiterName={recruiterName}
        recruiterRole={recruiterRole}
        isAiSpeaking={isAiSpeaking}
        isAwaitingAiResponse={isAwaitingAiResponse}
        speechTurn={speechTurn}
        onLoadError={handleRuntimeFallback}
        onContextLost={() =>
          handleRuntimeFallback('recruiter.fallback.contextLost')
        }
      />
    </Suspense>
  );
}

export default RecruiterAvatarPanel;
