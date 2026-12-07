import { APP_HOME } from '@/config/routes.config';
import { describe, expect, it } from 'vitest';

import { Route } from './verify-email';

const validateSearch = Route.options.validateSearch as (
  search: Record<string, unknown>,
) => {
  email: string;
  redirect: string;
};

describe('verify-email search', () => {
  it('defaults a missing redirect to the app home', () => {
    expect(validateSearch({})).toEqual({ email: '', redirect: APP_HOME });
  });

  it('keeps an explicit in-app redirect', () => {
    expect(
      validateSearch({ email: 'lea@example.com', redirect: '/organization' }),
    ).toEqual({ email: 'lea@example.com', redirect: '/organization' });
  });

  it('keeps an explicit redirect to the landing', () => {
    expect(validateSearch({ redirect: '/' })).toEqual({
      email: '',
      redirect: '/',
    });
  });

  it('rejects a redirect that is not an in-app path', () => {
    expect(validateSearch({ redirect: 'https://evil.example/phish' })).toEqual({
      email: '',
      redirect: APP_HOME,
    });
  });

  it('rejects a protocol-relative redirect', () => {
    expect(validateSearch({ redirect: '//evil.example' })).toEqual({
      email: '',
      redirect: APP_HOME,
    });
  });

  it('rejects a backslash redirect', () => {
    expect(validateSearch({ redirect: '/\\evil.example' })).toEqual({
      email: '',
      redirect: APP_HOME,
    });
  });
});
