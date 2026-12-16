import { Button } from '@/components/atoms/button';
import { Icon } from '@/components/atoms/icon';
import { FieldErrors } from '@/components/molecules/auth/field-errors';
import { PasswordField } from '@/components/molecules/auth/password-field';
import { InputMolecule } from '@/components/molecules/input-molecule';
import { usePostLogin } from '@/hooks/auth/useServices';
import { httpErrorKind } from '@/utils/error';
import {
  type ValidationKey,
  emailSchema,
  loginPasswordSchema,
  validateWithSchema,
} from '@/utils/validators';
import { useForm } from '@tanstack/react-form';
import { Link } from '@tanstack/react-router';
import { useState } from 'react';
import { Trans, useTranslation } from 'react-i18next';

/**
 * Key of the login error, from the status the server sends: never its own
 * message, which is English and, on purpose, the same for an unknown email,
 * a wrong password and an unverified account. Translated at render.
 */
const loginErrorKey = (error: unknown): ValidationKey => {
  switch (httpErrorKind(error)) {
    case 'unauthorized':
      return 'auth:loginForm.errors.invalidCredentials';
    case 'throttled':
      return 'auth:loginForm.errors.throttled';
    case 'network':
      return 'common:errors.network';
    case 'server':
      return 'auth:loginForm.errors.failed';
    default:
      return 'auth:loginForm.errors.unknown';
  }
};

/**
 * A component that renders a login form with username and password fields.
 *
 * This form uses a custom form hook that handles validation and submission.
 * It performs both client-side validation (checking for empty fields) and
 * potentially asynchronous validation through the validateLogin function.
 *
 * The form includes:
 * - Email input field with validation
 * - Password input field with validation
 * - Loading indicators during validation
 * - Submit button
 *
 * Visual styling is done with Tailwind CSS, creating a clean, shadowed card
 * with consistent spacing and typography.
 *
 * @returns A login form component with validation and styling
 */
export const LoginForm = () => {
  const { t } = useTranslation(['auth', 'common']);
  const postLogin = usePostLogin();
  const [serverError, setServerError] = useState<ValidationKey | null>(null);

  const form = useForm({
    defaultValues: {
      email: '',
      password: '',
    },
    onSubmit: ({ value }) => {
      setServerError(null);
      postLogin.mutate(
        {
          email: value.email,
          password: value.password,
        },
        {
          onError: (error: unknown) => {
            setServerError(loginErrorKey(error));
          },
          onSuccess: () => setServerError(null),
        },
      );
    },
  });

  return (
    <div className="flex flex-col w-full gap-6 max-w-96">
      <header className="flex flex-col items-start gap-1 lg:flex-row lg:items-center lg:gap-4">
        <h2 className="text-h3 text-idle">{t('loginForm.title')}</h2>
        <p className="text-body-l text-idle lg:mt-1">
          {t('loginForm.subtitle')}
        </p>
      </header>
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          e.stopPropagation();
          form.handleSubmit();
        }}
      >
        <form.Field
          name="email"
          validators={{
            onChange: ({ value }) => validateWithSchema(value, emailSchema),
          }}
        >
          {(field) => (
            <div className="flex flex-col gap-2">
              <InputMolecule
                id="email"
                autoComplete="username"
                inputType="base"
                type="email"
                name="email"
                value={field.state.value}
                onChange={(e) => field.handleChange(e.target.value)}
                onBlur={field.handleBlur}
                label={t('loginForm.emailLabel')}
                placeholder={t('loginForm.emailPlaceholder')}
              />
              <FieldErrors errors={field.state.meta.errors} />
            </div>
          )}
        </form.Field>
        <form.Field
          name="password"
          validators={{
            onChange: ({ value }) =>
              validateWithSchema(value, loginPasswordSchema),
          }}
        >
          {(field) => (
            <div className="flex flex-col gap-2">
              <PasswordField
                id="password"
                name="password"
                value={field.state.value}
                onChange={(e) => field.handleChange(e.target.value)}
                onBlur={field.handleBlur}
                label={t('loginForm.passwordLabel')}
                placeholder={t('loginForm.passwordPlaceholder')}
                autoComplete="current-password"
              />
              <FieldErrors errors={field.state.meta.errors} />
            </div>
          )}
        </form.Field>
        {serverError && (
          <div className="text-label-m text-error text-center" role="alert">
            {t(serverError)}
          </div>
        )}
        <Link
          to="/forgot-password"
          className="text-idle text-label-m underline hover:text-active cursor-pointer"
        >
          {t('loginForm.forgotPassword')}
        </Link>
        {/* Figma A1: 32px before the primary button (16px gap + 16px). */}
        <Button color="accent" type="submit" className="mt-4">
          <Icon icon="login" color="inherit" />
          {t('loginForm.submit')}
        </Button>
        <p className="text-idle text-label-m">
          <Trans
            t={t}
            i18nKey="loginForm.noAccount"
            components={{
              signup: (
                <Link
                  to="/register"
                  className="underline hover:text-active cursor-pointer"
                />
              ),
            }}
          />
        </p>
      </form>
    </div>
  );
};

export default LoginForm;
