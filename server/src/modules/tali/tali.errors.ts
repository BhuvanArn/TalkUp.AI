import { HttpException, HttpStatus } from "@nestjs/common";

/**
 * Closed list of Tali error codes. The web picks its i18n key from `code`;
 * `message` stays in English, for logs.
 *
 * Validation errors (400) and a missing session (401) are not in this list:
 * they keep Nest's own body, without `code`, and the web shows them as a
 * generic error.
 */
export const TALI_ERROR = {
  NOT_FOUND: "tali.not_found",
  RATE_LIMITED: "tali.rate_limited",
  // The codes below are raised by the message stream (lot 2b).
  BUSY: "tali.busy", // (lot 2b)
  NOTHING_TO_REGENERATE: "tali.nothing_to_regenerate", // (lot 2b)
  QUOTA_EXCEEDED: "tali.quota_exceeded", // (lot 2b)
  UNAVAILABLE: "tali.unavailable", // (lot 2b)
  UPSTREAM_ERROR: "tali.upstream_error", // (lot 2b)
  TIMEOUT: "tali.timeout", // (lot 2b)
  CONVERSATION_DELETED: "tali.conversation_deleted", // (lot 2b)
  SHUTDOWN: "tali.shutdown", // (lot 2b)
  // The provider's own rate limit (429): shared by every user of the account, so it
  // is not the user's throttler (`tali.rate_limited`) (lot 4).
  PROVIDER_BUSY: "tali.provider_busy",
  // The answer reached the output cap: its text is kept (lot 4).
  TRUNCATED: "tali.truncated",
  // A file of `attachmentIds`, or the one to delete, is missing, someone
  // else's or already sent; not `tali.not_found`, which says the
  // conversation is gone (lot 5).
  ATTACHMENT_NOT_FOUND: "tali.attachment_not_found",
  // Actions (#237, slice 4): an action missing or someone else's.
  ACTION_NOT_FOUND: "tali.action_not_found",
  // The action is no longer in the state the request needs (already
  // confirmed, cancelled or undone): a second click, another tab.
  ACTION_CONFLICT: "tali.action_conflict",
  // A pending action past its 24 h, or a done one past its undo window.
  ACTION_EXPIRED: "tali.action_expired",
  // Undo refused: the object changed (or went) since Tali changed it.
  ACTION_STALE: "tali.action_stale",
  // Retry refused: the reply made a change that is still in effect.
  HAS_ACTIONS: "tali.has_actions",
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
