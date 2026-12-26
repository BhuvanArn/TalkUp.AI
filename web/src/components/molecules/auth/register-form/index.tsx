import { Button } from '@/components/atoms/button';
import { Icon } from '@/components/atoms/icon';
import { FieldErrors } from '@/components/molecules/auth/field-errors';
import { PasswordField } from '@/components/molecules/auth/password-field';
import { InputMolecule } from '@/components/molecules/input-molecule';
import { usePostRegister } from '@/hooks/auth/useServices';
import { httpErrorKind, isValidationError } from '@/utils/error';
import {
  type ValidationKey,
  emailSchema,
  passwordSchema,
  usernameSchema,
  validateWithSchema,
} from '@/utils/validators';
import { useForm } from '@tanstack/react-form';
import { Link } from '@tanstack/react-router';
import { useId, useState } from 'react';
import { Trans, useTranslation } from 'react-i18next';

/**
 * Key of the sign-up error, from the status the server sends rather than its
 * own (English) message. Translated at render. The server answers 409 only
 * for an email that already has an account, a field it refuses with a 400
 * listing the fields, and every unusable organization code with a plain 400.
 */
const registerErrorKey = (
  error: unknown,
  withOrganizationCode: boolean,
): ValidationKey => {
  switch (httpErrorKind(error)) {
    case 'conflict':
      return 'auth:registerForm.errors.emailTaken';
    case 'badRequest':
      return withOrganizationCode && !isValidationError(error)
        ? 'auth:registerForm.errors.organizationCode'
        : 'auth:registerForm.errors.invalid';
    case 'throttled':
      return 'auth:registerForm.errors.throttled';
    case 'network':
      return 'common:errors.network';
    case 'server':
      return 'auth:registerForm.errors.failed';
    default:
      return 'auth:registerForm.errors.unknown';
  }
};

/**
 * A component that renders a registration form with username, email, and password fields.
 *
 * This form uses a custom form hook that handles validation and submission.
 * It performs both client-side validation and potentially asynchronous validation.
 *
 * The form includes:
 * - Username input field with validation
 * - Email input field with validation
 * - Password input field with validation
 * - Loading indicators during validation
 * - Submit button
 *
 * Visual styling is done with Tailwind CSS, creating a clean interface
 * with consistent spacing and typography matching the login form.
 *
 * @param initialCode - Optional organization code to prefill (F2), e.g. from `?code=`.
 * @returns A register form component with validation and styling
 */
export const RegisterForm = ({
  initialCode,
}: { initialCode?: string } = {}) => {
  const { t } = useTranslation(['auth', 'common']);
  const postRegister = usePostRegister();
  const [serverError, setServerError] = useState<ValidationKey | null>(null);
  // The username rule, read by screen readers with the field.
  const usernameHintId = useId();

  const form = useForm({
    defaultValues: {
      username: '',
      email: '',
      password: '',
      organizationCode: initialCode ?? '',
    },
    onSubmit: ({ value }) => {
      setServerError(null);
      const organizationCode = value.organizationCode.trim() || undefined;
      postRegister.mutate(
        {
          username: value.username,
          email: value.email,
          password: value.password,
          organizationCode,
        },
        {
          onError: (error: unknown) => {
            setServerError(registerErrorKey(error, Boolean(organizationCode)));
          },
          onSuccess: () => setServerError(null),
        },
      );
    },
  });

  return (
    <div className="flex flex-col w-full gap-6 max-w-96">
      <header className="flex flex-col items-start gap-1 lg:flex-row lg:items-center lg:gap-4">
        <h1 className="text-h3 text-idle">{t('registerForm.title')}</h1>
        <p className="text-body-l text-idle lg:mt-1">
          {t('registerForm.subtitle')}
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
          name="username"
          validators={{
            onChange: ({ value }) => validateWithSchema(value, usernameSchema),
          }}
        >
          {(field) => (
            <div className="flex flex-col gap-2">
              <InputMolecule
                id="username"
                autoComplete="username"
                inputType="base"
                type="text"
                name="username"
                value={field.state.value}
                onChange={(e) => field.handleChange(e.target.value)}
                onBlur={field.handleBlur}
                label={t('registerForm.usernameLabel')}
                placeholder={t('registerForm.usernamePlaceholder')}
                aria-describedby={usernameHintId}
              />
              {/* The server's rule (CreateUserDto), shown before the first
                  error and kept while typing. */}
              <p id={usernameHintId} className="text-label-s text-text-weaker">
                {t('registerForm.usernameHint')}
              </p>
              <FieldErrors errors={field.state.meta.errors} />
            </div>
          )}
        </form.Field>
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
                autoComplete="email"
                inputType="base"
                type="email"
                name="email"
                value={field.state.value}
                onChange={(e) => field.handleChange(e.target.value)}
                onBlur={field.handleBlur}
                label={t('registerForm.emailLabel')}
                placeholder={t('registerForm.emailPlaceholder')}
              />
              <FieldErrors errors={field.state.meta.errors} />
            </div>
          )}
        </form.Field>
        <form.Field
          name="password"
          validators={{
            onChange: ({ value }) => validateWithSchema(value, passwordSchema),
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
                label={t('registerForm.passwordLabel')}
                placeholder={t('registerForm.passwordPlaceholder')}
                hint={t('passwordField.hint')}
                autoComplete="new-password"
                showStrength
              />
              <FieldErrors errors={field.state.meta.errors} />
            </div>
          )}
        </form.Field>
        <form.Field
          name="organizationCode"
          validators={{
            // The server's rule (CreateUserDto): 4 to 32 characters, or empty.
            onChange: ({ value }) => {
              const code = value.trim();
              if (code.length > 32) {
                return 'auth:validation.organizationCodeTooLong' satisfies ValidationKey;
              }
              if (code.length > 0 && code.length < 4) {
                return 'auth:validation.organizationCodeTooShort' satisfies ValidationKey;
              }
              return undefined;
            },
          }}
        >
          {(field) => (
            <div className="flex flex-col gap-2">
              <InputMolecule
                id="organizationCode"
                autoComplete="off"
                inputType="base"
                type="text"
                name="organizationCode"
                value={field.state.value}
                onChange={(e) => field.handleChange(e.target.value)}
                onBlur={field.handleBlur}
                label={t('registerForm.organizationCodeLabel')}
                placeholder={t('registerForm.organizationCodePlaceholder')}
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
          to="/about"
          className="text-idle text-label-m underline hover:text-active cursor-pointer"
        >
          {t('registerForm.terms')}
        </Link>
        {/* Figma A2: 32px before the primary button (16px gap + 16px). */}
        <Button color="accent" type="submit" className="mt-4">
          <Icon icon="register" color="inherit" />
          {t('registerForm.submit')}
        </Button>
        <p className="text-idle text-label-m">
          <Trans
            t={t}
            i18nKey="registerForm.hasAccount"
            components={{
              signin: (
                <Link
                  to="/login"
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

export default RegisterForm;
