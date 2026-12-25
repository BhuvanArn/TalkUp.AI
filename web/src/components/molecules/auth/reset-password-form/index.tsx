import { BaseInput } from '@/components/atoms/base-input';
import { Button } from '@/components/atoms/button';
import { Icon } from '@/components/atoms/icon';
import { FieldErrors } from '@/components/molecules/auth/field-errors';
import { PasswordField } from '@/components/molecules/auth/password-field';
import {
  usePasswordResetComplete,
  usePostResendOtp,
} from '@/hooks/auth/useServices';
import { extractErrorMessage } from '@/utils/error';
import {
  type ValidationKey,
  emailSchema,
  otpCodeSchema,
  passwordSchema,
  validateWithSchema,
} from '@/utils/validators';
import { useForm } from '@tanstack/react-form';
import { Link } from '@tanstack/react-router';
import { useEffect, useState } from 'react';
import { Trans, useTranslation } from 'react-i18next';

const RESEND_COOLDOWN_SEC = 60;

/** An i18n key, translated at render, or a server message shown as is. */
type FormError = { key: ValidationKey } | { raw: string };

const toFormError = (error: unknown, fallback: ValidationKey): FormError => {
  const message = extractErrorMessage(error, '');
  return message ? { raw: message } : { key: fallback };
};

type ResetPasswordFormProps = {
  initialEmail: string;
};

export const ResetPasswordForm = ({ initialEmail }: ResetPasswordFormProps) => {
  const { t } = useTranslation(['auth', 'common']);
  const completeReset = usePasswordResetComplete();
  const resendOtp = usePostResendOtp();
  const [serverError, setServerError] = useState<FormError | null>(null);
  const [resendSecondsLeft, setResendSecondsLeft] = useState(0);

  const emailTrimmed = initialEmail.trim();
  const emailMissingOrInvalid =
    validateWithSchema(emailTrimmed, emailSchema) !== undefined;

  useEffect(() => {
    if (resendSecondsLeft <= 0) return;
    const timer = window.setInterval(() => {
      setResendSecondsLeft((s) => (s <= 1 ? 0 : s - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [resendSecondsLeft]);

  const startCooldown = () => {
    setResendSecondsLeft(RESEND_COOLDOWN_SEC);
  };

  const form = useForm({
    defaultValues: {
      otpCode: '',
      newPassword: '',
      confirmPassword: '',
    },
    onSubmit: ({ value }) => {
      setServerError(null);
      if (emailMissingOrInvalid) {
        setServerError({ key: 'resetPasswordForm.errors.missingEmail' });
        return;
      }
      const pwdErr = validateWithSchema(value.newPassword, passwordSchema);
      if (pwdErr) {
        setServerError({ key: pwdErr });
        return;
      }
      if (value.newPassword !== value.confirmPassword) {
        setServerError({ key: 'resetPasswordForm.errors.passwordMismatch' });
        return;
      }
      completeReset.mutate(
        {
          email: emailTrimmed,
          otpCode: value.otpCode.trim(),
          newPassword: value.newPassword,
        },
        {
          onError: (error: unknown) => {
            setServerError(
              toFormError(error, 'resetPasswordForm.errors.failed'),
            );
          },
        },
      );
    },
  });

  return (
    <div className="flex flex-col w-full gap-6 max-w-96">
      <header className="flex flex-col gap-1 items-start">
        <h1 className="text-h3 text-idle">{t('resetPasswordForm.title')}</h1>
        {emailTrimmed && !emailMissingOrInvalid ? (
          <p className="text-body-l text-idle">
            <Trans
              t={t}
              i18nKey="resetPasswordForm.description"
              components={{
                email: (
                  <span className="font-medium text-active">
                    {emailTrimmed}
                  </span>
                ),
              }}
            />
          </p>
        ) : (
          <p className="text-body-l text-idle">
            <Trans
              t={t}
              i18nKey="resetPasswordForm.missingEmailDescription"
              components={{
                back: (
                  <Link
                    to="/forgot-password"
                    className="underline hover:text-active cursor-pointer"
                  />
                ),
              }}
            />
          </p>
        )}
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
          name="otpCode"
          validators={{
            onChange: ({ value }) => validateWithSchema(value, otpCodeSchema),
          }}
        >
          {(field) => (
            <div className="flex flex-col gap-2 items-stretch">
              <label
                htmlFor="reset-otp"
                className="text-label-m text-text-weak"
              >
                {t('otpCode.label')}
              </label>
              <BaseInput
                id="reset-otp"
                name="otpCode"
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                value={field.state.value}
                onChange={(e) =>
                  field.handleChange(
                    e.target.value.replace(/\D/g, '').slice(0, 6),
                  )
                }
                onBlur={field.handleBlur}
                placeholder="000000"
                aria-invalid={field.state.meta.errors.length > 0}
                className="w-full text-center font-mono text-h3 tabular-nums tracking-[0.35em] placeholder:tracking-[0.35em] py-3"
              />
              <FieldErrors errors={field.state.meta.errors} />
            </div>
          )}
        </form.Field>

        <form.Field
          name="newPassword"
          validators={{
            onChange: ({ value }) => validateWithSchema(value, passwordSchema),
          }}
        >
          {(field) => (
            <div className="flex flex-col gap-2">
              <PasswordField
                id="reset-new-password"
                name="newPassword"
                value={field.state.value}
                onChange={(e) => field.handleChange(e.target.value)}
                onBlur={field.handleBlur}
                label={t('resetPasswordForm.newPasswordLabel')}
                placeholder={t('resetPasswordForm.newPasswordPlaceholder')}
                hint={t('passwordField.hint')}
                autoComplete="new-password"
                showStrength
              />
              <FieldErrors errors={field.state.meta.errors} />
            </div>
          )}
        </form.Field>

        <form.Field name="confirmPassword">
          {(field) => (
            <div className="flex flex-col gap-2">
              <PasswordField
                id="reset-confirm-password"
                name="confirmPassword"
                value={field.state.value}
                onChange={(e) => field.handleChange(e.target.value)}
                onBlur={field.handleBlur}
                label={t('resetPasswordForm.confirmPasswordLabel')}
                placeholder={t('resetPasswordForm.confirmPasswordPlaceholder')}
                autoComplete="new-password"
              />
            </div>
          )}
        </form.Field>

        {serverError && (
          <div className="text-label-m text-error text-center" role="alert">
            {'key' in serverError ? t(serverError.key) : serverError.raw}
          </div>
        )}

        {/* Figma A1: 32px before the primary button (16px gap + 16px). */}
        <Button
          color="accent"
          type="submit"
          className="mt-4"
          disabled={completeReset.isPending || emailMissingOrInvalid}
        >
          <Icon icon="register" color="inherit" />
          {t('resetPasswordForm.submit')}
        </Button>
      </form>

      <div className="flex flex-col gap-2 items-center">
        <Button
          color="neutral"
          type="button"
          disabled={
            resendOtp.isPending ||
            resendSecondsLeft > 0 ||
            emailMissingOrInvalid
          }
          onClick={() => {
            setServerError(null);
            if (emailMissingOrInvalid) {
              setServerError({ key: 'resetPasswordForm.errors.missingEmail' });
              return;
            }
            resendOtp.mutate(
              { email: emailTrimmed, purpose: 'RESET_PASSWORD' },
              {
                onSuccess: () => {
                  startCooldown();
                },
                onError: (error: unknown) => {
                  setServerError(
                    toFormError(error, 'otpCode.errors.resendFailed'),
                  );
                  if (
                    typeof error === 'object' &&
                    error !== null &&
                    'response' in error &&
                    typeof (error as { response?: { status?: number } })
                      .response?.status === 'number' &&
                    (error as { response: { status: number } }).response
                      .status === 429
                  ) {
                    startCooldown();
                  }
                },
              },
            );
          }}
        >
          <Icon icon="arrow-right" color="inherit" />
          {resendSecondsLeft > 0
            ? t('otpCode.resendCountdown', { seconds: resendSecondsLeft })
            : t('otpCode.resend')}
        </Button>
        {/* Shown to everyone: an unverified account gets no reset code, and
            the server answers it like an unknown address. */}
        <p className="text-idle text-label-m text-center">
          <Trans
            t={t}
            i18nKey="resetPasswordForm.neverVerified"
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
      </div>

      <p className="text-idle text-label-m">
        <Link
          to="/login"
          className="underline hover:text-active cursor-pointer"
        >
          {t('resetPasswordForm.backToLogin')}
        </Link>
      </p>
    </div>
  );
};

export default ResetPasswordForm;
