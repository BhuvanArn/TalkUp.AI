import { APP_HOME } from '@/config/routes.config';
import { describe, expect, it } from 'vitest';

import { inAppPath } from './in-app-path';

describe('inAppPath', () => {
  it.each([
    undefined,
    null,
    12,
    '',
    'notes',
    'https://evil.example/phish',
    '//evil.example',
    '//evil.example/path',
    '/\\evil.example',
    '/\\evil.example/path',
  ])('falls back to the app home for %s', (value) => {
    expect(inAppPath(value)).toBe(APP_HOME);
  });

  it.each(['/', '/notes', '/organization', '/verify-email'])(
    'keeps the in-app path %s',
    (value) => {
      expect(inAppPath(value)).toBe(value);
    },
  );
});
