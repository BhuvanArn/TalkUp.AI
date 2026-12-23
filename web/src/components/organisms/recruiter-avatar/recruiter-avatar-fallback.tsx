import {
  RECRUITER_DISPLAY_NAME,
  RECRUITER_DISPLAY_ROLE_KEY,
} from '@/config/recruiter-avatar';
import { cn } from '@/utils/cn';
import { useTranslation } from 'react-i18next';

interface RecruiterAvatarFallbackProps {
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

      {fallbackReason ? (
        <p className="absolute top-3 right-3 max-w-[12rem] rounded bg-surface/90 px-2 py-1 text-[10px] text-text-weak">
          {fallbackReason}
        </p>
      ) : null}
    </div>
  );
}

export default RecruiterAvatarFallback;
