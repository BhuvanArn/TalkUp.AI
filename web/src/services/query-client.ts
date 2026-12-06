import { QueryClient } from '@tanstack/react-query';

/**
 * The app's one QueryClient. `main.tsx` provides it to React; route guards run
 * outside React (`beforeLoad`), so they import it from here to read the same
 * cache as `useAuthStatus` instead of fetching their own copy.
 */
export const queryClient = new QueryClient();
