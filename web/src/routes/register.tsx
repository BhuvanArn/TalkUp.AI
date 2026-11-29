import AuthPageShell from '@/components/molecules/auth-page-shell';
import RegisterForm from '@/components/molecules/auth/register-form';
import { createPublicRouteGuard } from '@/utils/auth.guards';
import { createFileRoute } from '@tanstack/react-router';

export const Route = createFileRoute('/register')({
  validateSearch: (search: Record<string, unknown>) => ({
    code: typeof search.code === 'string' ? search.code : '',
  }),
  beforeLoad: createPublicRouteGuard('/register'),
  component: Register,
});

function Register() {
  const { code } = Route.useSearch();

  return (
    <AuthPageShell>
      <RegisterForm initialCode={code} />
    </AuthPageShell>
  );
}
