import axios from 'axios';
import i18next from 'i18next';

/**
 * Type representing various error shapes we might encounter
 */
type ErrorWithResponse = {
  response?: {
    data?: unknown;
  };
};

type ErrorWithMessage = {
  message?: string;
};

type ErrorInput =
  | string
  | Error
  | ErrorWithResponse
  | ErrorWithMessage
  | unknown;

/**
 * Type guard to check if error has a response property (Axios-like error)
 */
const hasResponse = (error: unknown): error is ErrorWithResponse => {
  return (
    typeof error === 'object' &&
    error !== null &&
    'response' in error &&
    typeof (error as ErrorWithResponse).response === 'object'
  );
};

/**
 * Type guard to check if error has a message property
 */
const hasMessage = (error: unknown): error is ErrorWithMessage => {
  return (
    typeof error === 'object' &&
    error !== null &&
    'message' in error &&
    typeof (error as ErrorWithMessage).message === 'string'
  );
};

/**
 * Extract a human-friendly error message from various error shapes.
 *
 * This helper understands common patterns returned by HTTP clients and servers
 * (for example Axios' `error.response.data.message` or a plain `{ message }`)
 * and falls back to a safe fallback message without exposing internal details.
 *
 * Security: This function explicitly avoids exposing internal error details,
 * stack traces, or sensitive data structures to prevent information leakage.
 *
 * @param error - The thrown error or server response object.
 * @param fallback - Message to use when no suitable message can be extracted.
 * @returns A readable error message string safe for UI display.
 */
export const extractErrorMessage = (
  error: ErrorInput,
  fallback: string = i18next.t('common:errors.generic'),
): string => {
  if (!error) return fallback;

  if (typeof error === 'string') return error;

  // Handle HTTP response errors (e.g., Axios, fetch)
  if (hasResponse(error) && error.response?.data) {
    const data = error.response.data;

    if (typeof data === 'string') return data;

    if (typeof data === 'object' && data !== null) {
      const dataObj = data as Record<string, unknown>;

      const formatMessage = (value: unknown): string | null => {
        if (!value && value !== 0) return null;
        if (typeof value === 'string') return value;
        if (Array.isArray(value)) {
          const parts = value.filter((v) => typeof v === 'string') as string[];
          if (parts.length) return parts.join(', ');
          return null;
        }
        if (typeof value === 'object' && value !== null) {
          // try to extract nested message
          const inner = (value as Record<string, unknown>).message;
          if (typeof inner === 'string') return inner;
          if (Array.isArray(inner)) {
            const parts = inner.filter(
              (v) => typeof v === 'string',
            ) as string[];
            if (parts.length) return parts.join(', ');
          }
        }

        return null;
      };

      // Prefer `message` (even when it's an array) over `error`.
      const prioritized =
        formatMessage(dataObj.message) ?? formatMessage(dataObj.error);
      if (prioritized) return prioritized;
    }

    // Don't expose raw data structures - use fallback instead
    return fallback;
  }

  // Only use error.message if it looks like a user-friendly message
  if (hasMessage(error) && error.message) {
    const message = error.message;
    // Includes the English messages axios generates on the client (no server
    // message to show), so non-English users get the translated fallback.
    const technicalPrefixes = [
      'Network Error',
      'Request failed with status code',
      'timeout of',
      'Request aborted',
      'canceled',
      'maxContentLength size of',
      'maxBodyLength size of',
      'Unsupported protocol',
      'Failed to fetch',
      'TypeError:',
      'ReferenceError:',
      'SyntaxError:',
      'Internal Server Error',
    ];

    const isTechnicalError = technicalPrefixes.some((prefix) =>
      message.startsWith(prefix),
    );

    if (isTechnicalError) {
      return fallback;
    }

    return message;
  }

  // Default to fallback
  return fallback;
};

/**
 * What kind of failure an HTTP call ended in, read from the status the server
 * already sends. Lets a screen say what happened and what to do without
 * showing the server's own (English, technical) message.
 *
 * - `network`: no answer at all (offline, server unreachable, timeout)
 * - `badRequest` (400), `unauthorized` (401, 403), `conflict` (409),
 *   `tooLarge` (413), `throttled` (429), `server` (5xx)
 * - `unknown`: anything else, including a request the app cancelled
 */
export type HttpErrorKind =
  | 'network'
  | 'badRequest'
  | 'unauthorized'
  | 'conflict'
  | 'tooLarge'
  | 'throttled'
  | 'server'
  | 'unknown';

export const httpErrorKind = (error: unknown): HttpErrorKind => {
  if (!axios.isAxiosError(error)) return 'unknown';
  if (error.code === 'ERR_CANCELED') return 'unknown';
  const status = error.response?.status;
  if (status === undefined) return 'network';
  if (status === 400) return 'badRequest';
  if (status === 401 || status === 403) return 'unauthorized';
  if (status === 409) return 'conflict';
  if (status === 413) return 'tooLarge';
  if (status === 429) return 'throttled';
  if (status >= 500) return 'server';
  return 'unknown';
};

/**
 * Whether a 400 comes from the server's DTO validation, not from a business
 * rule: `PostValidationPipe` lists the fields in `errors`, Nest's default
 * `ValidationPipe` sends `message` as an array. Only the shape is read, never
 * the text.
 */
export const isValidationError = (error: unknown): boolean => {
  if (!axios.isAxiosError(error) || error.response?.status !== 400) {
    return false;
  }
  const data = error.response.data as
    | { errors?: unknown; message?: unknown }
    | undefined;
  return Array.isArray(data?.errors) || Array.isArray(data?.message);
};
