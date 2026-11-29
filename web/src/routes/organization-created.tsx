import AuthPageShell from '@/components/molecules/auth-page-shell';
import OrganizationCreated from '@/components/molecules/auth/organization-created';
import ConvincingBanner from '@/components/molecules/convincing-banner';
import { createPublicRouteGuard } from '@/utils/auth.guards';
import { createFileRoute } from '@tanstack/react-router';

export const Route = createFileRoute('/organization-created')({
  validateSearch: (search: Record<string, unknown>) => ({
    organizationName:
      typeof search.organizationName === 'string'
        ? search.organizationName
        : '',
    email: typeof search.email === 'string' ? search.email : '',
  }),
  beforeLoad: createPublicRouteGuard('/organization-created'),
  component: OrganizationCreatedPage,
});

function OrganizationCreatedPage() {
  const { organizationName, email } = Route.useSearch();

  return (
    // Testimonial panel: hidden below md (768px), half the width up to lg,
    // then the 512px column of Figma A1/A2.
    <div className="grid min-h-screen md:grid-cols-2 lg:grid-cols-[minmax(0,1fr)_512px]">
      <AuthPageShell>
        <OrganizationCreated
          organizationName={organizationName}
          email={email}
        />
      </AuthPageShell>
      <ConvincingBanner />
    </div>
  );
}
