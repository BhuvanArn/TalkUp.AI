/**
 * The browser's IANA time zone, for the server to write dates in. Undefined
 * when the browser cannot tell; the server then uses Europe/Paris.
 */
export const browserTimeZone = (): string | undefined => {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || undefined;
  } catch {
    return undefined;
  }
};
