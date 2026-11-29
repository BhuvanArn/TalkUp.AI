import AuthPageShell from '@/components/molecules/auth-page-shell';
import ForgotPasswordForm from '@/components/molecules/auth/forgot-password-form';
import ConvincingBanner from '@/components/molecules/convincing-banner';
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
    // Testimonial panel: hidden below md (768px), half the width up to lg,
    // then the 512px column of Figma A1/A2.
    <div className="grid min-h-screen md:grid-cols-2 lg:grid-cols-[minmax(0,1fr)_512px]">
      <AuthPageShell>
        <ForgotPasswordForm initialEmail={email} />
      </AuthPageShell>
      <ConvincingBanner />
    </div>
  );
}
