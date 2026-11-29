import AuthPageShell from '@/components/molecules/auth-page-shell';
import RegisterOrganizationForm from '@/components/molecules/auth/register-organization-form';
import ConvincingBanner from '@/components/molecules/convincing-banner';
import { createPublicRouteGuard } from '@/utils/auth.guards';
import { createFileRoute } from '@tanstack/react-router';

export const Route = createFileRoute('/register-organization')({
  beforeLoad: createPublicRouteGuard('/register-organization'),
  component: RegisterOrganization,
});

function RegisterOrganization() {
  return (
    // Testimonial panel: hidden below md (768px), half the width up to lg,
    // then the 512px column of Figma A1/A2.
    <div className="grid min-h-screen md:grid-cols-2 lg:grid-cols-[minmax(0,1fr)_512px]">
      <AuthPageShell>
        <RegisterOrganizationForm />
      </AuthPageShell>
      <ConvincingBanner />
    </div>
  );
}
