import { Suspense, lazy, useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';

import RecruiterAvatarFallback from './recruiter-avatar-fallback';
import RecruiterAvatarLoading from './recruiter-avatar-loading';
import type {
  RecruiterAvatarPanelProps,
  RecruiterFallbackReasonKey,
} from './types';

const RecruiterAvatar3D = lazy(() =>
  import('./recruiter-avatar-3d').then((module) => ({
    default: module.RecruiterAvatar3D,
  })),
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
        isAwaitingAiResponse={isAwaitingAiResponse}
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
