import { APP_HOME } from '@/config/routes.config';

/**
 * In-app path for a post-auth redirect, or the signed-in home.
 *
 * `startsWith('/')` is not enough. `//evil.example` is protocol-relative,
 * and `/\evil.example` is the backslash form some browsers treat the same
 * way. Both fall back to the signed-in home. `?redirect=/` and
 * `?redirect=/notes` still win.
 */
export function inAppPath(value: unknown): string {
  return isInAppPath(value) ? value : APP_HOME;
}

/** Whether a value is a path of the app, by the rule above. */
export function isInAppPath(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.startsWith('/') &&
    !value.startsWith('//') &&
    !value.startsWith('/\\')
  );
}
