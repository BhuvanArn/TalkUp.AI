import AuthPageShell from '@/components/molecules/auth-page-shell';
import VerifyEmailForm from '@/components/molecules/auth/verify-email-form';
import ConvincingBanner from '@/components/molecules/convincing-banner';
import { createPublicRouteGuard } from '@/utils/auth.guards';
import { inAppPath } from '@/utils/in-app-path';
import { createFileRoute } from '@tanstack/react-router';

export const Route = createFileRoute('/verify-email')({
  validateSearch: (search: Record<string, unknown>) => ({
    email: typeof search.email === 'string' ? search.email : '',
    // Same-origin paths only. Anything else, including `//` and `/\`, falls
    // back to the signed-in home. An explicit in-app `?redirect=` still wins.
    redirect: inAppPath(search.redirect),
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
