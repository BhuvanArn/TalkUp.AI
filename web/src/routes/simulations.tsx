import SimulationFlow from '@/components/organisms/simulation-flow';
import { isRecruiterPersonaId } from '@/config/recruiter-personas';
import { createAuthGuard } from '@/utils/auth.guards';
import { createFileRoute } from '@tanstack/react-router';

export interface SimulationSearch {
  personaId?: string;
}

export const Route = createFileRoute('/simulations')({
  validateSearch: (search: Record<string, unknown>): SimulationSearch => {
    const raw = typeof search.personaId === 'string' ? search.personaId : '';
    return {
      personaId: isRecruiterPersonaId(raw) ? raw : undefined,
    };
  },
  beforeLoad: createAuthGuard('/simulations'),
  component: Simulations,
});

function Simulations() {
  const { personaId } = Route.useSearch();
  const navigate = Route.useNavigate();

  return (
    <SimulationFlow
      personaId={isRecruiterPersonaId(personaId) ? personaId : null}
      onPersonaChange={(id) => {
        void navigate({ search: { personaId: id ?? undefined } });
      }}
    />
  );
}
