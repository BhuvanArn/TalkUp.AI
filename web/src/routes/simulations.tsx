import { APP_HOME } from '@/config/routes.config';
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
    throw redirect({ to: APP_HOME, replace: true });
  },
});
