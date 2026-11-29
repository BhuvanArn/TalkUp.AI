import AuthPageShell from '@/components/molecules/auth-page-shell';
import RegisterOrganizationForm from '@/components/molecules/auth/register-organization-form';
import { createPublicRouteGuard } from '@/utils/auth.guards';
import { createFileRoute } from '@tanstack/react-router';

export const Route = createFileRoute('/register-organization')({
  beforeLoad: createPublicRouteGuard('/register-organization'),
  component: RegisterOrganization,
});

function RegisterOrganization() {
  return (
    <AuthPageShell>
      <RegisterOrganizationForm />
    </AuthPageShell>
  );
}
