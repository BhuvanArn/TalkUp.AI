import { SimulationAnalytics } from '@/components/organisms/simulation-analytics';
import { createAuthGuard } from '@/utils/auth.guards';
import { createFileRoute } from '@tanstack/react-router';

export const Route = createFileRoute('/applications/$applicationId/analytics')({
  beforeLoad: createAuthGuard('/applications/$applicationId/analytics'),
  component: ApplicationAnalytics,
});

/** Analytics of one job application: its simulations and their analysis. */
function ApplicationAnalytics() {
  const { applicationId } = Route.useParams();
  // The router keeps the component when only the id changes: the key resets
  // the chosen simulation.
  return (
    <SimulationAnalytics key={applicationId} applicationId={applicationId} />
  );
}
