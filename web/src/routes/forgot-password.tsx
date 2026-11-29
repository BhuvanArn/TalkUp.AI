import AuthPageShell from '@/components/molecules/auth-page-shell';
import ForgotPasswordForm from '@/components/molecules/auth/forgot-password-form';
import { createFileRoute } from '@tanstack/react-router';

export const Route = createFileRoute('/forgot-password')({
  validateSearch: (search: Record<string, unknown>) => ({
    email: typeof search.email === 'string' ? search.email : '',
  }),
  component: ForgotPassword,
});

function ForgotPassword() {
  const { email } = Route.useSearch();
  return (
    <AuthPageShell>
      <ForgotPasswordForm initialEmail={email} />
    </AuthPageShell>
  );
}
