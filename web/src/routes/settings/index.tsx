import { createAuthGuard } from '@/utils/auth.guards';
import { createFileRoute, redirect } from '@tanstack/react-router';

const authGuard = createAuthGuard('/settings/');

/**
 * /settings: the account settings live on /profile (its tabs: General,
 * Appearance, Notifications, Integrations, Security). This route and the
 * splat next to it only keep old links working.
 */
export const Route = createFileRoute('/settings/')({
  beforeLoad: async () => {
    await authGuard();
    throw redirect({ to: '/profile', replace: true });
  },
});
