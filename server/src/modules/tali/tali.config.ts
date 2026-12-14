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
 * Must stay at or above the lifetime of the stream lock
 * (`TALI_LOCK_TTL_SEC`): while the lock is held a reply is legitimately
 * `streaming`, and the sweep must not fail it under a live stream.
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

/**
 * Lock on a conversation while a reply streams. It outlives the cut-off by 30
 * seconds, the time left to store the reply, and must not exceed
 * `TALI_STREAMING_ORPHAN_MS`.
 */
export const TALI_LOCK_TTL_SEC = 120;

/**
 * A reply is cut this long after its lock was taken: the preparation, the
 * reading of the context and Groq's delays all count.
 */
export const TALI_STREAM_TIMEOUT_MS = 90_000;

/** An SSE comment is sent this often so proxies keep the stream open. */
export const TALI_PING_INTERVAL_MS = 15_000;

/** Timeout of one request to Groq. */
export const TALI_GROQ_TIMEOUT_MS = 60_000;

/**
 * Output cap of each call to the model. gpt-oss spends its reasoning tokens
 * out of it too: at 1 500, answers with a table or STAR examples (1 150 to
 * 1 600 tokens with `reasoning_effort: "low"`, smoke of PR #252) were cut mid
 * sentence. 4 096 leaves more than twice that. Only what is produced is
 * billed and debited, so a higher cap costs nothing on short answers; a
 * message stays bounded by 5 calls (§9). An answer that still reaches it ends
 * in `tali.truncated`, its text kept.
 */
export const TALI_MAX_OUTPUT_TOKENS = 4096;

/** Estimated tokens of earlier messages sent back with each message. */
export const TALI_HISTORY_TOKEN_BUDGET = 6000;

export const TALI_DAILY_TOKEN_BUDGET_DEFAULT = 200_000;

/** The daily counter outlives its UTC day, then expires by itself. */
export const TALI_BUDGET_TTL_SEC = 48 * 60 * 60;

/** Tokens a user may spend per UTC day. `TALI_DAILY_TOKEN_BUDGET` overrides. */
export function loadTaliDailyTokenBudget(): number {
  const value = Number(process.env.TALI_DAILY_TOKEN_BUDGET);
  return Number.isFinite(value) && value > 0
    ? Math.trunc(value)
    : TALI_DAILY_TOKEN_BUDGET_DEFAULT;
}

/** Token estimate when the provider gave no usage: about 4 characters each. */
export const estimateTokens = (chars: number): number => Math.ceil(chars / 4);

/**
 * Rounds of tool calls per reply. After the last one the model is called once
 * more without tools, which forces it to answer.
 */
export const TALI_MAX_TOOL_ROUNDS = 4;

/**
 * Tool calls run per round. The model may ask for more at once: the extra
 * ones are answered with an error and neither run, shown nor stored.
 */
export const TALI_MAX_TOOL_CALLS_PER_ROUND = 5;

/** Cap on what a tool hands back to the model, its <data> tags left out. */
export const TALI_TOOL_OUTPUT_MAX_CHARS = 6000;
