import { iconMap } from '@/components/atoms/icon/icon-map';
import Logo from '@/components/molecules/logo';
import { useAvatarPreload } from '@/components/organisms/recruiter-avatar/useAvatarPreload';
import { RecruiterSelectPage } from '@/components/organisms/recruiter-select';
import SimulationBriefing from '@/components/organisms/simulation-briefing';
import { SimulationWorkspace } from '@/components/organisms/simulation-workspace';
import { getRecruiterAvatar } from '@/config/recruiter-avatar';
import type { RecruiterPersonaId } from '@/config/recruiter-personas';
import {
  type CallContext,
  readResumableCall,
} from '@/utils/simulation/callContext';
import { Link, useNavigate } from '@tanstack/react-router';
import { useLayoutEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

const BackIcon = iconMap['arrow-left'];

const BACK_CLASS =
  'text-button-m text-text-weak hover:text-text focus-ring rounded-button inline-flex items-center gap-2 px-2 py-1 transition-colors max-lg:min-h-11';

interface SimulationFlowProps {
  applicationId: string;
  /** "Product Designer at Qonto", once the application is known. */
  jobLabel?: string;
  personaId: RecruiterPersonaId | null;
  onPersonaChange: (personaId: RecruiterPersonaId | null) => void;
}

/**
 * The simulation page, without the app's sidebar: pick a recruiter, the
 * briefing, then the interview room.
 */
export default function SimulationFlow({
  applicationId,
  jobLabel,
  personaId,
  onPersonaChange,
}: SimulationFlowProps) {
  const { t } = useTranslation('app');
  const navigate = useNavigate();
  // A call interrupted by a reload goes straight back to its room.
  const [session, setSession] = useState<{
    call: CallContext;
    resume: boolean;
  } | null>(() => {
    const call = readResumableCall(applicationId);
    return call ? { call, resume: true } : null;
  });

  // Held here, not in the briefing: the download goes on into the room.
  const recruiterId = session?.call.personaId ?? personaId;
  useAvatarPreload(
    recruiterId ? getRecruiterAvatar(recruiterId).modelUrl : null,
  );

  // The recruiter page and the briefing share one URL, so the shell keeps the
  // scroll of the first: on a phone, the microphone check opened off screen.
  const pageRef = useRef<HTMLDivElement>(null);
  const shownPersonaId = useRef(personaId);
  useLayoutEffect(() => {
    if (shownPersonaId.current === personaId) return;
    shownPersonaId.current = personaId;
    const main = pageRef.current?.closest('main');
    if (main) main.scrollTop = 0;
  }, [personaId]);

  if (session) {
    return (
      <SimulationWorkspace
        call={session.call}
        resume={session.resume}
        title={
          jobLabel
            ? t('simulations.room.title', { job: jobLabel })
            : t('simulations.room.titleNoJob')
        }
        onExit={() => {
          void navigate({
            to: '/applications/$applicationId/analytics',
            params: { applicationId },
          });
        }}
        onAbort={() => {
          onPersonaChange(session.call.personaId);
          setSession(null);
        }}
      />
    );
  }

  return (
    <div ref={pageRef} className="bg-surface flex min-h-full flex-col">
      <header className="bg-background border-border flex h-14 shrink-0 items-center justify-between gap-4 border-b px-4 lg:px-6">
        <Logo />
        <Link
          to="/applications/$applicationId/roadmap"
          params={{ applicationId }}
          className={BACK_CLASS}
        >
          <BackIcon size={18} aria-hidden="true" />
          {t('simulations.backToApplication')}
        </Link>
      </header>
      {personaId ? (
        <SimulationBriefing
          personaId={personaId}
          jobLabel={jobLabel}
          onChangeRecruiter={() => onPersonaChange(null)}
          onStart={({ cameraOn }) =>
            setSession({
              resume: false,
              call: {
                applicationId,
                personaId,
                cameraOn,
                startedAt: null,
                phase: 'presentation',
                answers: 0,
              },
            })
          }
        />
      ) : (
        <RecruiterSelectPage onStart={onPersonaChange} />
      )}
    </div>
  );
}
