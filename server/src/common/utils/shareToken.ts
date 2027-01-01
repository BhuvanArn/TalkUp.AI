import { randomBytes } from "crypto";

/** 32 random bytes in base64url. */
const TOKEN_PATTERN = /^[\w-]{43}$/;

/** The secret part of a private link: whoever has it can read what it opens. */
export const createShareToken = (): string =>
  randomBytes(32).toString("base64url");

/** Spares a query for an address that cannot exist. */
export const isShareToken = (token: string): boolean =>
  TOKEN_PATTERN.test(token);
