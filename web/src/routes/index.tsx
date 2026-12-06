import LandingPage from '@/components/organisms/landing-page';
import { APP_HOME } from '@/config/routes.config';
import { useAuthStatus } from '@/hooks/auth/useServices';
import { Navigate, createFileRoute } from '@tanstack/react-router';

/**
 * Paint the landing immediately. A `beforeLoad` guard used to await
 * `/auth/status` before anything rendered, so logged-out visitors saw a
 * blank page for the whole round trip.
 *
 * A signed-in visitor is sent to the app home once `useAuthStatus` resolves,
 * through `<Navigate replace>`. That is the same `['auth', 'status']` query
 * the root layout already runs — leave `anonymousAllowed` off or the cache
 * key splits and the status is fetched twice. A pending or failed status
 * leaves the landing up. On a cold load a signed-in visitor can see the
 * landing until the response arrives; a warm cache redirects on first render.
 * The hero still paints its headline in that interval, and records the view
 * only once this query says the visitor is signed out.
 */
const LandingRoute = () => {
  const { data } = useAuthStatus();
  if (data?.isAuthenticated) return <Navigate to={APP_HOME} replace />;
  return <LandingPage />;
};

export const Route = createFileRoute('/')({
  component: LandingRoute,
});
