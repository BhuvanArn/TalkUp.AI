import {
  AUTH_STATUS_QUERY_KEY,
  AUTH_STATUS_STALE_TIME,
} from '@/config/auth-status';
import { APP_HOME } from '@/config/routes.config';
import { useAuth } from '@/contexts/AuthContext';
import AuthService from '@/services/auth/http';
import { useCalendarStore } from '@/stores/useCalendarStore';
import { heroVariantData, trackEvent } from '@/utils/analytics';
import { type AuthStatus, checkAuthStatus } from '@/utils/auth.guards';
import { extractErrorMessage } from '@/utils/error';
import { inAppPath } from '@/utils/in-app-path';
import { clearSimulationStorage } from '@/utils/simulation/noteDraft';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from '@tanstack/react-router';
import i18next from 'i18next';
import toast from 'react-hot-toast';

const authService = new AuthService();

/**
 * Role/org for UI gating (B4); also drives the `/` redirect. The route guards read
 * the same cache entry (`AUTH_STATUS_QUERY_KEY`), so a status fetched here spares
 * them a request, and the other way round.
 *
 * Set `anonymousAllowed` when the caller renders for logged-out visitors, so a 401 resolves
 * to ANONYMOUS instead of bouncing the browser to /login. See `checkAuthStatus`.
 */
export const useAuthStatus = ({
  anonymousAllowed,
}: { anonymousAllowed?: boolean } = {}) => {
  return useQuery<AuthStatus>({
    // Distinct key per variant. Sharing one key would let whichever observer fetches
    // first decide the flag for every other caller (mount-order dependent), leaking
    // the anonymous no-refresh behaviour onto guarded pages.
    queryKey: anonymousAllowed
      ? [...AUTH_STATUS_QUERY_KEY, 'anonymous']
      : AUTH_STATUS_QUERY_KEY,
    queryFn: () => checkAuthStatus({ anonymousAllowed }),
    staleTime: AUTH_STATUS_STALE_TIME,
  });
};

/**
 * Custom hook for user registration functionality.
 *
 * This hook uses React Query's useMutation to handle the registration process.
 * It takes username, email, and password as inputs, sends them to the authentication service,
 * and the server sets an HTTP-only cookie containing the JWT.
 *
 * @returns A mutation object that can be used to trigger the registration process
 * and monitor its state.
 */
export const usePostRegister = () => {
  const router = useRouter();

  return useMutation({
    mutationFn: async ({
      username,
      email,
      password,
      organizationCode,
    }: {
      username: string;
      email: string;
      password: string;
      organizationCode?: string;
    }) => {
      return await authService.postRegister(
        username,
        email,
        password,
        organizationCode,
      );
    },
    onSuccess: (_data, variables) => {
      trackEvent('signup_completed', {
        withOrganizationCode: Boolean(variables.organizationCode),
        ...heroVariantData(),
      });
      toast.success(i18next.t('auth:toasts.verificationCodeSent'));
      router.navigate({
        to: '/verify-email',
        search: { email: variables.email, redirect: APP_HOME },
      });
    },
    // No toast: the register form, the only caller, shows what happened
    // and what to do next to its fields.
    onError: (error) => {
      console.error('Error during registration:', error);
    },
  });
};

/**
 * F12: org signup → acknowledgement page → OTP verification → lands on
 * /organization. The interstitial /organization-created page confirms the org
 * was created and surfaces the admin username before verification.
 */
export const usePostRegisterOrganization = () => {
  const router = useRouter();

  return useMutation({
    mutationFn: async ({
      organizationName,
      email,
      password,
    }: {
      organizationName: string;
      email: string;
      password: string;
    }) => {
      return await authService.postRegisterOrganization(
        organizationName,
        email,
        password,
      );
    },
    onSuccess: (_data, variables) => {
      trackEvent('organization_created');
      toast.success(i18next.t('auth:toasts.verificationCodeSent'));
      router.navigate({
        to: '/organization-created',
        search: {
          organizationName: variables.organizationName,
          email: variables.email,
        },
      });
    },
    onError: (error) => {
      toast.error(
        extractErrorMessage(
          error,
          i18next.t('auth:toasts.organizationSignupFailed'),
        ),
      );
      console.error('Error during organization signup:', error);
    },
  });
};

/**
 * Confirms email with OTP; server sets HttpOnly cookies on success.
 */
export const usePostVerifyEmail = () => {
  const { login } = useAuth();
  const router = useRouter();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({
      email,
      otpCode,
      redirectTo,
    }: {
      email: string;
      otpCode: string;
      redirectTo: string;
    }) => {
      await authService.postVerifyEmail(email, otpCode);
      return { redirectTo };
    },
    onSuccess: (data) => {
      // The org admin signup verifies through this same hook; `flow` keeps the
      // candidate funnel (signup_completed -> email_verified) under 100%.
      trackEvent('email_verified', {
        flow:
          data.redirectTo === '/organization' ? 'organization' : 'candidate',
      });
      login();
      // Fresh session on this tab — drop any leftover cache (incl. role/org)
      // from a prior account so stale cross-account state can't render.
      queryClient.clear();
      toast.success(i18next.t('auth:toasts.emailVerified'));
      router.navigate({ to: data.redirectTo });
    },
  });
};

export const usePostResendOtp = () => {
  return useMutation({
    mutationFn: async ({
      email,
      purpose,
    }: {
      email: string;
      purpose: 'REGISTER' | 'RESET_PASSWORD' | 'NEW_DEVICE';
    }) => {
      return await authService.postResendOtp(email, purpose);
    },
    onSuccess: () => {
      toast.success(i18next.t('auth:toasts.codeResent'));
    },
  });
};

/**
 * Step 1 of password reset: request OTP email (navigate to /reset-password in onSuccess from the form).
 */
export const usePostPasswordResetRequest = () => {
  return useMutation({
    mutationFn: async ({ email }: { email: string }) => {
      return await authService.postPasswordResetRequest(email);
    },
  });
};

/**
 * Step 2: verify OTP (sets resetToken cookie) then set new password.
 */
export const usePasswordResetComplete = () => {
  const router = useRouter();

  return useMutation({
    mutationFn: async ({
      email,
      otpCode,
      newPassword,
    }: {
      email: string;
      otpCode: string;
      newPassword: string;
    }) => {
      await authService.postPasswordResetVerify(email, otpCode);
      await authService.patchPasswordUpdate(newPassword);
    },
    onSuccess: () => {
      toast.success(i18next.t('auth:toasts.passwordUpdated'));
      router.navigate({ to: '/login' });
    },
  });
};

/**
 * Custom hook for user login functionality.
 *
 * This hook uses React Query's useMutation to handle the login process.
 * It takes email and password as inputs, sends them to the authentication service,
 * and the server sets an HTTP-only cookie containing the JWT.
 *
 * @returns A mutation object that can be used to trigger the login process
 * and monitor its state.
 */
export const usePostLogin = () => {
  const { login } = useAuth();
  const router = useRouter();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({
      email,
      password,
    }: {
      email: string;
      password: string;
    }) => {
      return await authService.postLogin(email, password);
    },
    onSuccess: () => {
      login();
      // Discard any cache left over from a previous session on this tab (incl.
      // role/org) so the newly signed-in account fetches its own data fresh.
      queryClient.clear();
      toast.success(i18next.t('auth:toasts.loginSucceeded'));

      const search = new URLSearchParams(window.location.search);
      // An explicit in-app `?redirect=` still wins, including a redirect back
      // to the landing. A missing, external, protocol-relative (`//`) or
      // backslash (`/\`) value goes to the signed-in home, so login does not
      // paint the guest page while auth status is fetched again.
      const redirectTo = inAppPath(search.get('redirect'));
      router.navigate({ to: redirectTo });
    },
    // No toast: the login form, the only caller, shows what happened and
    // what to do next under its fields.
    onError: (error) => {
      console.error('Error during login:', error);
    },
  });
};

/**
 * Custom hook for user logout functionality.
 *
 * This hook uses React Query's useMutation to handle the logout process.
 * It calls the logout endpoint which clears the HTTP-only cookie on the server.
 *
 * @returns A mutation object that can be used to trigger the logout process
 * and monitor its state.
 */
export const usePostLogout = () => {
  const { logout } = useAuth();
  const router = useRouter();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async () => {
      return await authService.postLogout();
    },
    onSuccess: () => {
      logout();
      // Drop every cached query so the next account to sign in on this tab never
      // sees the previous user's data (profile, role/org, applications, etc.).
      queryClient.clear();
      useCalendarStore.getState().reset();
      clearSimulationStorage();
      toast.success(i18next.t('auth:toasts.logoutSucceeded'));
      router.navigate({ to: '/login' });
    },
    onError: (error) => {
      // Even if the server call fails we still log out locally — clear too.
      logout();
      queryClient.clear();
      useCalendarStore.getState().reset();
      clearSimulationStorage();
      toast.error(i18next.t('auth:toasts.logoutFailed'));
      console.error('Error during logout:', error);
      router.navigate({ to: '/login' });
    },
  });
};
