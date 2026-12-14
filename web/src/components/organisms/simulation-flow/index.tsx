import { iconMap } from '@/components/atoms/icon/icon-map';
import Logo from '@/components/molecules/logo';
import { RecruiterSelectPage } from '@/components/organisms/recruiter-select';
import SimulationBriefing from '@/components/organisms/simulation-briefing';
import { SimulationWorkspace } from '@/components/organisms/simulation-workspace';
import type { RecruiterPersonaId } from '@/config/recruiter-personas';
import {
  type CallContext,
  readResumableCall,
} from '@/hooks/simulation/callContext';
import { Link, useNavigate } from '@tanstack/react-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

const BackIcon = iconMap['arrow-left'];

const BACK_CLASS =
  'text-button-m text-text-weak hover:text-text focus-ring rounded-button inline-flex items-center gap-2 px-2 py-1 transition-colors';

interface SimulationFlowProps {
  /** Unset for a practice interview outside an application. */
  applicationId?: string;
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
    const call = readResumableCall(applicationId ?? null);
    return call ? { call, resume: true } : null;
  });

  if (session) {
    return (
      <SimulationWorkspace
        call={session.call}
        resume={session.resume}
        title={
          jobLabel
            ? t('simulations.room.title', { job: jobLabel })
            : t('simulations.room.titlePractice')
        }
        onExit={() => {
          if (applicationId) {
            void navigate({
              to: '/applications/$applicationId/analytics',
              params: { applicationId },
            });
            return;
          }
          setSession(null);
          onPersonaChange(null);
        }}
        onAbort={() => {
          onPersonaChange(session.call.personaId);
          setSession(null);
        }}
      />
    );
  }

  return (
    <div className="bg-surface flex min-h-full flex-col">
      <header className="bg-background border-border flex h-14 shrink-0 items-center justify-between gap-4 border-b px-4 lg:px-6">
        <Logo />
        {applicationId ? (
          <Link
            to="/applications/$applicationId/roadmap"
            params={{ applicationId }}
            className={BACK_CLASS}
          >
            <BackIcon size={18} aria-hidden="true" />
            {t('simulations.backToApplication')}
          </Link>
        ) : (
          <Link to="/applications" className={BACK_CLASS}>
            <BackIcon size={18} aria-hidden="true" />
            {t('simulations.backToApplications')}
          </Link>
        )}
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
                applicationId: applicationId ?? null,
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
