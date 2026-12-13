import { RecruiterSelectPage } from '@/components/organisms/recruiter-select';
import { SimulationWorkspace } from '@/components/organisms/simulation-workspace';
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

  if (!isRecruiterPersonaId(personaId)) {
    return (
      <div className="min-h-full bg-surface">
        <RecruiterSelectPage
          onStart={(id) => {
            void navigate({ search: { personaId: id } });
          }}
        />
      </div>
    );
  }

  return (
    <SimulationWorkspace
      personaId={personaId}
      onChangeRecruiter={() => {
        void navigate({ search: { personaId: undefined } });
      }}
    />
  );
}
