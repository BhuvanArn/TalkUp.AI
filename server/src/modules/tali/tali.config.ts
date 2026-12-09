/** Conversations are purged this long after their last activity. */
export const TALI_RETENTION_DAYS = 30;

/** Conversations deleted per purge query. */
export const TALI_PURGE_BATCH_SIZE = 500;

/** A reply still `streaming` after this long was orphaned by a dead server. */
export const TALI_STREAMING_ORPHAN_MS = 2 * 60 * 1000;

/**
 * Whether the daily retention cron should run. `TALI_CRON_ENABLED` wins when
 * set; otherwise it is off in Railway PR preview environments, like the
 * simulation cron, so idle previews stay quiet.
 */
export function isTaliCronEnabled(): boolean {
  const explicit = process.env.TALI_CRON_ENABLED?.trim().toLowerCase();
  if (explicit === "true") return true;
  if (explicit === "false") return false;

  const railwayEnv = process.env.RAILWAY_ENVIRONMENT_NAME ?? "";
  return !/-pr-\d+$/i.test(railwayEnv);
}
