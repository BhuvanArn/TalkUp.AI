import { HttpException, HttpStatus } from "@nestjs/common";

/**
 * Closed list of Tali error codes. The web picks its i18n key from `code`;
 * `message` stays in English, for logs.
 */
export const TALI_ERROR = {
  NOT_FOUND: "tali.not_found",
  BUSY: "tali.busy",
  NOTHING_TO_REGENERATE: "tali.nothing_to_regenerate",
  QUOTA_EXCEEDED: "tali.quota_exceeded",
  RATE_LIMITED: "tali.rate_limited",
  UNAVAILABLE: "tali.unavailable",
  UPSTREAM_ERROR: "tali.upstream_error",
  TIMEOUT: "tali.timeout",
  CONVERSATION_DELETED: "tali.conversation_deleted",
  SHUTDOWN: "tali.shutdown",
} as const;

export type TaliErrorCode = (typeof TALI_ERROR)[keyof typeof TALI_ERROR];

/** HTTP error whose body is `{statusCode, code, message}`. */
export class TaliException extends HttpException {
  constructor(
    status: HttpStatus,
    public readonly code: TaliErrorCode,
    message: string,
  ) {
    super({ statusCode: status, code, message }, status);
  }
}

export const taliNotFound = (): TaliException =>
  new TaliException(
    HttpStatus.NOT_FOUND,
    TALI_ERROR.NOT_FOUND,
    "Conversation not found.",
  );

export const taliBusy = (): TaliException =>
  new TaliException(
    HttpStatus.CONFLICT,
    TALI_ERROR.BUSY,
    "A reply is already streaming in this conversation.",
  );

export const taliUnavailable = (reason: string): TaliException =>
  new TaliException(
    HttpStatus.SERVICE_UNAVAILABLE,
    TALI_ERROR.UNAVAILABLE,
    reason,
  );
