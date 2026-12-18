import {
  RECRUITER_DISPLAY_NAME,
  RECRUITER_DISPLAY_ROLE_KEY,
} from '@/config/recruiter-avatar';
import { cn } from '@/utils/cn';
import { useTranslation } from 'react-i18next';

interface RecruiterAvatarFallbackProps {
  isAiSpeaking: boolean;
  recruiterName?: string;
  recruiterRole?: string;
  portraitUrl?: string;
  fallbackReason?: string | null;
  className?: string;
}

/**
 * Static fallback when WebGL or the 3D avatar fails to load.
 * Uses the existing interviewer photo asset.
 */
export function RecruiterAvatarFallback({
  isAiSpeaking,
  recruiterName = RECRUITER_DISPLAY_NAME,
  recruiterRole,
  portraitUrl = '/recruiters/sophie-martin.jpg',
  fallbackReason,
  className,
}: RecruiterAvatarFallbackProps) {
  const { t } = useTranslation('app');
  const role = recruiterRole ?? t(RECRUITER_DISPLAY_ROLE_KEY);

  return (
    <div className={cn('relative h-full w-full', className)}>
      <img
        src={portraitUrl}
        alt={`${recruiterName}, ${role}`}
        className="h-full w-full object-cover object-[center_25%]"
      />

      <div
        className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-scrim/70 to-transparent px-4 pb-4 pt-10" // design-ok: scrim keeping text legible over the scene, pre-existing
      >
        <p className="text-sm font-semibold text-on-media">{recruiterName}</p>
        <p className="text-xs text-on-media/80">{role}</p>
      </div>

      {isAiSpeaking ? <SpeakingBadge label={t('recruiter.speaking')} /> : null}

      {fallbackReason ? (
        <p className="absolute top-3 right-3 max-w-[12rem] rounded bg-surface/90 px-2 py-1 text-[10px] text-text-weak">
          {fallbackReason}
        </p>
      ) : null}
    </div>
  );
}

// Same chip as "Preparing a reply…" on the video: the corner keeps one look.
function SpeakingBadge({ label }: { label: string }) {
  return (
    <div className="bg-stage text-on-media text-body-s rounded-button absolute top-4 left-4 flex items-center gap-2 px-2 py-1">
      <span className="flex gap-0.5" aria-hidden="true">
        <span className="h-3 w-1 rounded-full bg-accent motion-safe:animate-pulse" />
        <span className="h-3 w-1 rounded-full bg-accent motion-safe:animate-pulse [animation-delay:150ms]" />
        <span className="h-3 w-1 rounded-full bg-accent motion-safe:animate-pulse [animation-delay:300ms]" />
      </span>
      {label}
    </div>
  );
}

export default RecruiterAvatarFallback;
