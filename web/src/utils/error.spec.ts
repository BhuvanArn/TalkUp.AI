import { changeLanguage } from '@/i18n';
import i18next from 'i18next';
import { afterEach, describe, expect, it } from 'vitest';

import { extractErrorMessage, httpErrorKind, isValidationError } from './error';

const GENERIC_EN = 'Something went wrong. Please try again.';
const GENERIC_FR = 'Une erreur est survenue. Veuillez réessayer.';

describe('extractErrorMessage', () => {
  it('falls back to the generic error when there is nothing to show', () => {
    expect(extractErrorMessage(undefined)).toBe(GENERIC_EN);
    expect(extractErrorMessage({})).toBe(GENERIC_EN);
  });

  it('uses a custom fallback when one is passed', () => {
    expect(extractErrorMessage(undefined, 'Custom')).toBe('Custom');
  });

  it('returns a string error as is', () => {
    expect(extractErrorMessage('Plain message')).toBe('Plain message');
  });

  it('prefers the server message from the response body', () => {
    expect(
      extractErrorMessage({
        response: { data: { message: ['Email taken', 'Too short'] } },
        message: 'Request failed with status code 400',
      }),
    ).toBe('Email taken, Too short');
    expect(
      extractErrorMessage({ response: { data: { error: 'Forbidden' } } }),
    ).toBe('Forbidden');
  });

  it('does not expose a raw response body', () => {
    expect(extractErrorMessage({ response: { data: { code: 42 } } })).toBe(
      GENERIC_EN,
    );
  });

  it('keeps a user-friendly error message', () => {
    expect(extractErrorMessage(new Error('Invalid credentials'))).toBe(
      'Invalid credentials',
    );
  });

  it.each([
    'Network Error',
    'Request failed with status code 500',
    'timeout of 10000ms exceeded',
    'Request aborted',
    'canceled',
    'maxContentLength size of 2000 exceeded',
    'maxBodyLength size of 2000 exceeded',
    'Unsupported protocol ftp:',
    'Failed to fetch',
    'TypeError: x is undefined',
  ])('treats the client-side message "%s" as technical', (message) => {
    expect(extractErrorMessage(new Error(message))).toBe(GENERIC_EN);
  });

  describe('in French', () => {
    afterEach(async () => {
      await i18next.changeLanguage('en');
      localStorage.clear();
    });

    it('replaces an English axios message with the French fallback', async () => {
      await changeLanguage('fr');

      expect(
        extractErrorMessage(new Error('Request failed with status code 404')),
      ).toBe(GENERIC_FR);
      expect(extractErrorMessage(new Error('timeout of 5000ms exceeded'))).toBe(
        GENERIC_FR,
      );
    });
  });
});

describe('httpErrorKind', () => {
  const axiosError = (status?: number, code?: string) =>
    Object.assign(new Error('Request failed'), {
      isAxiosError: true,
      code,
      response: status === undefined ? undefined : { status, data: {} },
    });

  it.each([
    [400, 'badRequest'],
    [401, 'unauthorized'],
    [403, 'unauthorized'],
    [409, 'conflict'],
    [413, 'tooLarge'],
    [429, 'throttled'],
    [500, 'server'],
    [503, 'server'],
    [404, 'unknown'],
  ])('reads %s as %s', (status, kind) => {
    expect(httpErrorKind(axiosError(status))).toBe(kind);
  });

  it('reads a request without an answer as a network failure', () => {
    expect(httpErrorKind(axiosError(undefined, 'ERR_NETWORK'))).toBe('network');
  });

  it('does not report a request the app cancelled', () => {
    expect(httpErrorKind(axiosError(undefined, 'ERR_CANCELED'))).toBe(
      'unknown',
    );
  });

  it('reads anything that is not an HTTP error as unknown', () => {
    expect(httpErrorKind(new Error('boom'))).toBe('unknown');
    expect(httpErrorKind(undefined)).toBe('unknown');
  });
});

describe('isValidationError', () => {
  const bad = (data: unknown, status = 400) =>
    Object.assign(new Error('Request failed'), {
      isAxiosError: true,
      response: { status, data },
    });

  it('spots the field list of PostValidationPipe and Nest pipes', () => {
    expect(isValidationError(bad({ errors: [{ field: 'username' }] }))).toBe(
      true,
    );
    expect(isValidationError(bad({ message: ['username too short'] }))).toBe(
      true,
    );
  });

  it('leaves out a business 400 and other statuses', () => {
    expect(isValidationError(bad({ message: 'Invalid code' }))).toBe(false);
    expect(isValidationError(bad({ errors: [] }, 422))).toBe(false);
    expect(isValidationError(new Error('boom'))).toBe(false);
  });
});
