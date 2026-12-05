import LandingPage from '@/components/organisms/landing-page';
import { APP_HOME } from '@/config/routes.config';
import { useAuthStatus } from '@/hooks/auth/useServices';
import { createFileRoute, useNavigate } from '@tanstack/react-router';
import { useEffect } from 'react';

/**
 * Paint the landing immediately. A `beforeLoad` guard used to await
 * `/auth/status` (outside the React Query cache) before anything rendered, so
 * logged-out visitors saw a blank page for the whole round trip.
 *
 * Signed-in visitors are sent to the app home once `useAuthStatus` resolves.
 * That is the same `['auth', 'status']` query the root layout already runs, so
 * this adds no request — leave `anonymousAllowed` off or the cache key splits
 * and the status is fetched twice. A pending or failed status leaves the page
 * up: only a positive authenticated result redirects.
 *
 * Trade-off: on a cold load a signed-in visitor can see the landing until the
 * response arrives. The page unmounts on the render that learns they are
 * signed in (nothing left to click), then this replaces the history entry. A
 * warm cache already holds the status, so the first render skips the landing.
 */
const LandingRoute = () => {
  const navigate = useNavigate();
  const { data } = useAuthStatus();
  const isAuthenticated = data?.isAuthenticated === true;

  useEffect(() => {
    if (!isAuthenticated) {
      return;
    }
    void navigate({ to: APP_HOME, replace: true });
  }, [isAuthenticated, navigate]);

  if (isAuthenticated) {
    return null;
  }

  return <LandingPage />;
};

export const Route = createFileRoute('/')({
  component: LandingRoute,
});
