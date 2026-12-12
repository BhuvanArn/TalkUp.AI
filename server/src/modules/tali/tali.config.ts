import { isCronEnabled } from "@common/utils/cronEnabled";

/** Conversations are purged this long after their last activity. */
export const TALI_RETENTION_DAYS = 30;

/**
 * A conversation still without a message this long after its creation is
 * purged. Until then it stays out of the list but can be opened by its id.
 */
export const TALI_EMPTY_CONVERSATION_TTL_HOURS = 24;

/** Conversations deleted per purge query. */
export const TALI_PURGE_BATCH_SIZE = 500;

/**
 * A reply still `streaming` after this long was orphaned by a dead server.
 *
 * Must stay at or above the lifetime of the stream lock (lot 2b): while the
 * lock is held a reply is legitimately `streaming`, and the sweep must not
 * fail it under a live stream.
 */
export const TALI_STREAMING_ORPHAN_MS = 2 * 60 * 1000;

/**
 * Whether the daily retention cron should run. `TALI_CRON_ENABLED` wins when
 * set; otherwise it is off in Railway PR preview environments, like the
 * simulation cron, so idle previews stay quiet.
 */
export function isTaliCronEnabled(): boolean {
  return isCronEnabled("TALI_CRON_ENABLED");
}
