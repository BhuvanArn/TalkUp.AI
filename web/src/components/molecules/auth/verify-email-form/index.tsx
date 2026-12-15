import { BaseInput } from '@/components/atoms/base-input';
import { Button } from '@/components/atoms/button';
import { Icon } from '@/components/atoms/icon';
import { FieldErrors } from '@/components/molecules/auth/field-errors';
import { usePostResendOtp, usePostVerifyEmail } from '@/hooks/auth/useServices';
import { httpErrorKind } from '@/utils/error';
import {
  emailSchema,
  otpCodeSchema,
  validateWithSchema,
} from '@/utils/validators';
import { useForm } from '@tanstack/react-form';
import { Link } from '@tanstack/react-router';
import type { TFunction } from 'i18next';
import { useEffect, useState } from 'react';
import { Trans, useTranslation } from 'react-i18next';

const RESEND_COOLDOWN_SEC = 60;

/**
 * What the verification error says, from the status the server sends rather
 * than its own (English) message: a wrong, used or expired code answers 400
 * or 401.
 */
const verifyErrorMessage = (
  error: unknown,
  t: TFunction<['auth', 'common']>,
): string => {
  switch (httpErrorKind(error)) {
    case 'badRequest':
    case 'unauthorized':
      return t('verifyEmailForm.errors.invalidCode');
    case 'throttled':
      return t('verifyEmailForm.errors.throttled');
    case 'network':
      return t('common:errors.network');
    default:
      return t('verifyEmailForm.errors.failed');
  }
};

type VerifyEmailFormProps = {
  initialEmail: string;
  redirectTo: string;
};

export const VerifyEmailForm = ({
  initialEmail,
  redirectTo,
}: VerifyEmailFormProps) => {
  const { t } = useTranslation(['auth', 'common']);
  const verifyEmail = usePostVerifyEmail();
  const resendOtp = usePostResendOtp();
  const [serverError, setServerError] = useState<string | null>(null);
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
    },
    onSubmit: ({ value }) => {
      setServerError(null);
      if (emailMissingOrInvalid) {
        setServerError(t('verifyEmailForm.errors.missingEmail'));
        return;
      }
      verifyEmail.mutate(
        {
          email: emailTrimmed,
          otpCode: value.otpCode.trim(),
          redirectTo,
        },
        {
          onError: (error: unknown) => {
            setServerError(verifyErrorMessage(error, t));
          },
        },
      );
    },
  });

  return (
    <div className="flex flex-col w-full gap-6 max-w-96">
      <header className="flex flex-col gap-1 items-start">
        <h2 className="text-h3 text-idle">{t('verifyEmailForm.title')}</h2>
        {emailTrimmed && !emailMissingOrInvalid ? (
          <p className="text-body-l text-idle">
            <Trans
              t={t}
              i18nKey="verifyEmailForm.description"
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
              i18nKey="verifyEmailForm.missingEmailDescription"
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
                htmlFor="verify-otp"
                className="text-label-m text-text-weak"
              >
                {t('otpCode.label')}
              </label>
              <BaseInput
                id="verify-otp"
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
        {serverError && (
          <div className="text-label-m text-error text-center" role="alert">
            {serverError}
          </div>
        )}
        {/* Figma A1: 32px before the primary button (16px gap + 16px). */}
        <Button
          color="accent"
          type="submit"
          className="mt-4"
          disabled={verifyEmail.isPending || emailMissingOrInvalid}
        >
          <Icon icon="register" color="inherit" />
          {t('verifyEmailForm.submit')}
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
              setServerError(t('verifyEmailForm.errors.missingEmail'));
              return;
            }
            resendOtp.mutate(
              { email: emailTrimmed, purpose: 'REGISTER' },
              {
                onSuccess: () => {
                  startCooldown();
                },
                onError: (error: unknown) => {
                  const kind = httpErrorKind(error);
                  if (kind === 'throttled') {
                    setServerError(t('otpCode.errors.resendThrottled'));
                    startCooldown();
                  } else if (kind === 'network') {
                    setServerError(t('common:errors.network'));
                  } else {
                    setServerError(t('otpCode.errors.resendFailed'));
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
      </div>

      <p className="text-idle text-label-m">
        <Link
          to="/login"
          className="underline hover:text-active cursor-pointer"
        >
          {t('verifyEmailForm.backToLogin')}
        </Link>
      </p>
    </div>
  );
};

export default VerifyEmailForm;
