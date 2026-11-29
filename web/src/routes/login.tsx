import AuthPageShell from '@/components/molecules/auth-page-shell';
import LoginForm from '@/components/molecules/auth/login-form';
import ConvincingBanner from '@/components/molecules/convincing-banner';
import { createPublicRouteGuard } from '@/utils/auth.guards';
import { createFileRoute } from '@tanstack/react-router';

export const Route = createFileRoute('/login')({
  beforeLoad: createPublicRouteGuard('/login'),
  component: Login,
});

function Login() {
  return (
    // Testimonial panel: hidden below md (768px), half the width up to lg,
    // then the 512px column of Figma A1/A2.
    <div className="grid min-h-screen md:grid-cols-2 lg:grid-cols-[minmax(0,1fr)_512px]">
      <AuthPageShell>
        <LoginForm />
      </AuthPageShell>
      <ConvincingBanner />
    </div>
  );
}
