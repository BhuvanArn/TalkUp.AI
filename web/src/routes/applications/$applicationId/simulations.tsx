import SimulationFlow from '@/components/organisms/simulation-flow';
import type { RecruiterPersonaId } from '@/config/recruiter-personas';
import { useApplications } from '@/services/applications/hooks';
import { applicationTitle } from '@/utils/applicationName';
import { createAuthGuard } from '@/utils/auth.guards';
import { createFileRoute } from '@tanstack/react-router';
import { useState } from 'react';

export const Route = createFileRoute(
  '/applications/$applicationId/simulations',
)({
  beforeLoad: createAuthGuard('/applications/$applicationId/simulations'),
  component: ApplicationSimulations,
});

function ApplicationSimulations() {
  const { applicationId } = Route.useParams();
  const [personaId, setPersonaId] = useState<RecruiterPersonaId | null>(null);
  const { data: applications } = useApplications();
  const application = applications?.find(
    (item) => item.applicationId === applicationId,
  );

  // Only the id is needed: the server loads the CV and offer from it. The job
  // label is cosmetic and left out until the application list has it.
  return (
    <SimulationFlow
      key={applicationId}
      applicationId={applicationId}
      jobLabel={
        application ? applicationTitle(application) || undefined : undefined
      }
      personaId={personaId}
      onPersonaChange={setPersonaId}
    />
  );
}
