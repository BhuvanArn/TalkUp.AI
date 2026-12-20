import { createAuthGuard } from '@/utils/auth.guards';
import { createFileRoute, redirect } from '@tanstack/react-router';

const authGuard = createAuthGuard('/settings/$');

/**
 * /settings/* (the old profile, billing, integrations and security stubs):
 * every path goes to /profile, where the account settings live.
 */
export const Route = createFileRoute('/settings/$')({
  beforeLoad: async () => {
    await authGuard();
    throw redirect({ to: '/profile', replace: true });
  },
});
