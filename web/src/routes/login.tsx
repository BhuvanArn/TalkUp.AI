import AuthPageShell from '@/components/molecules/auth-page-shell';
import LoginForm from '@/components/molecules/auth/login-form';
import { createPublicRouteGuard } from '@/utils/auth.guards';
import { createFileRoute } from '@tanstack/react-router';

export const Route = createFileRoute('/login')({
  beforeLoad: createPublicRouteGuard('/login'),
  component: Login,
});

function Login() {
  return (
    <AuthPageShell>
      <LoginForm />
    </AuthPageShell>
  );
}
