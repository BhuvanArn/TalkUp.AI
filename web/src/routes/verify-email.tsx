import AuthPageShell from '@/components/molecules/auth-page-shell';
import VerifyEmailForm from '@/components/molecules/auth/verify-email-form';
import ConvincingBanner from '@/components/molecules/convincing-banner';
import { APP_HOME } from '@/config/routes.config';
import { createPublicRouteGuard } from '@/utils/auth.guards';
import { createFileRoute } from '@tanstack/react-router';

export const Route = createFileRoute('/verify-email')({
  validateSearch: (search: Record<string, unknown>) => ({
    email: typeof search.email === 'string' ? search.email : '',
    // Same-origin paths only. A missing or external value falls back to the
    // signed-in home; an explicit `?redirect=` that starts with `/` still wins.
    redirect:
      typeof search.redirect === 'string' && search.redirect.startsWith('/')
        ? search.redirect
        : APP_HOME,
  }),
  beforeLoad: createPublicRouteGuard('/verify-email'),
  component: VerifyEmailPage,
});

function VerifyEmailPage() {
  const { email, redirect } = Route.useSearch();

  return (
    <div className="grid grid-cols-[1fr_512px] min-h-screen">
      <AuthPageShell>
        <VerifyEmailForm initialEmail={email} redirectTo={redirect} />
      </AuthPageShell>
      <ConvincingBanner />
    </div>
  );
}
