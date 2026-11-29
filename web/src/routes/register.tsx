import AuthPageShell from '@/components/molecules/auth-page-shell';
import RegisterForm from '@/components/molecules/auth/register-form';
import ConvincingBanner from '@/components/molecules/convincing-banner';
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
    // Testimonial panel: hidden below md (768px), half the width up to lg,
    // then the 512px column of Figma A1/A2.
    <div className="grid min-h-screen md:grid-cols-2 lg:grid-cols-[minmax(0,1fr)_512px]">
      <AuthPageShell>
        <RegisterForm initialCode={code} />
      </AuthPageShell>
      <ConvincingBanner />
    </div>
  );
}
