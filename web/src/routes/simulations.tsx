import { createAuthGuard } from '@/utils/auth.guards';
import { createFileRoute, redirect } from '@tanstack/react-router';

const authGuard = createAuthGuard('/simulations');

/**
 * A simulation always trains on one application (#260): old links and typed
 * URLs land on the list, where the user picks one.
 */
export const Route = createFileRoute('/simulations')({
  beforeLoad: async () => {
    await authGuard();
    throw redirect({ to: '/applications', replace: true });
  },
});
