import { createFileRoute, redirect } from '@tanstack/react-router';

/**
 * /settings/* (the old profile, billing, integrations and security stubs):
 * every path goes to /profile, where the account settings live.
 */
export const Route = createFileRoute('/settings/$')({
  beforeLoad: () => {
    throw redirect({ to: '/profile', replace: true });
  },
});
