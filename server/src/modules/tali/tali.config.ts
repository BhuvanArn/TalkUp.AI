import { isCronEnabled } from "@common/utils/cronEnabled";
import { getLlmModel, getLlmProvider } from "@common/utils/llm";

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
 * reading of the context and the model's delays all count.
 */
export const TALI_STREAM_TIMEOUT_MS = 90_000;

/** An SSE comment is sent this often so proxies keep the stream open. */
export const TALI_PING_INTERVAL_MS = 15_000;

/** Timeout of one request to the model. */
export const TALI_LLM_TIMEOUT_MS = 60_000;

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

// ---- Attachments (lot 5) ----

/** Largest file Tali reads, in bytes. */
export const TALI_ATTACHMENT_MAX_BYTES = 10 * 1024 * 1024;

/** Files joined to one message, and sent in one upload request. */
export const TALI_ATTACHMENTS_PER_MESSAGE = 3;

/** A PDF with more pages is refused (`pdf.too_many_pages`). */
export const TALI_ATTACHMENT_MAX_PDF_PAGES = 20;

/** Text kept from one file, cut beyond. */
export const TALI_ATTACHMENT_MAX_CHARS = 40_000;

/** A PDF text layer shorter than this is a scan: it is read by OCR. */
export const TALI_ATTACHMENT_MIN_TEXT_CHARS = 80;

/** Whole time to read one file: OCR, vision and waiting for a slot included. */
export const TALI_ATTACHMENT_READ_TIMEOUT_MS = 30_000;

/** Time given to the vision model, within the file's own budget. */
export const TALI_VISION_TIMEOUT_MS = 20_000;

/** Output cap of the vision model's description. */
export const TALI_VISION_MAX_OUTPUT_TOKENS = 2048;

/** Longest side of an image once re-encoded, before the vision model. */
export const TALI_IMAGE_MAX_SIDE_PX = 2000;

/**
 * Largest image read, in pixels, from its header: decoding allocates 4 bytes
 * a pixel before the image is shrunk. 50 million covers a phone photo
 * (12 to 50 MP) and refuses a small file that declares a huge bitmap.
 */
export const TALI_IMAGE_MAX_PIXELS = 50_000_000;

/**
 * Characters of the files joined to the message being answered, all files
 * together, sent in full in the data message. The files of earlier messages
 * only send a short entry, unless they are short (below): the model reads
 * them again with `read_attachment`.
 */
export const TALI_ATTACHMENT_PROMPT_BUDGET_CHARS = 24_000;

/**
 * An earlier file this short goes in full, from what the budget leaves: on the
 * real model, an entry alone did not make Tali reread a file the question did
 * not name (smoke of PR #255).
 */
export const TALI_ATTACHMENT_SHORT_CHARS = 2000;

/** Start of an earlier file shown in its entry, so the model knows what it is. */
export const TALI_ATTACHMENT_PREVIEW_CHARS = 300;

/** Earlier files listed in the data message, the most recent first. */
export const TALI_ATTACHMENT_CATALOGUE_MAX = 10;

/** What `read_attachment` hands back at once; the model asks for more by offset. */
export const TALI_ATTACHMENT_TOOL_MAX_CHARS = 12_000;

/** A file uploaded and never sent is purged this long after its upload. */
export const TALI_ATTACHMENT_ORPHAN_TTL_HOURS = 24;

/**
 * The model that describes images. With Mistral, Tali's own model, which reads
 * them. With Groq, the one named by `GROQ_VISION_MODEL`, without a default: its
 * vision models are previews that come and go (§15). Null when unset: images
 * are then read by OCR only.
 */
export function getTaliVisionModel(): string | null {
  if (getLlmProvider() === "mistral") return getLlmModel();
  return process.env.GROQ_VISION_MODEL?.trim() || null;
}

/**
 * Whether Tali is offered its write tools (rename an application, add a note,
 * an agenda event…). Off unless `TALI_WRITE_TOOLS_ENABLED` is `true`: a write
 * must never happen before the web shows its receipt (#237, slice 4).
 */
export function isTaliWriteToolsEnabled(): boolean {
  return process.env.TALI_WRITE_TOOLS_ENABLED?.trim().toLowerCase() === "true";
}

/** Writes Tali may make or propose in one reply; the next ones are refused. */
export const TALI_MAX_ACTIONS_PER_MESSAGE = 3;

/** How long a pending action waits for the user, and a done one can be undone. */
export const TALI_ACTION_WINDOW_MS = 24 * 60 * 60 * 1000;

/** Longest title Tali gives a note or an agenda event. */
export const TALI_ACTION_TITLE_MAX_CHARS = 120;

/** Longest text Tali writes into a note at once (plain text, before HTML). */
export const TALI_NOTE_TEXT_MAX_CHARS = 8000;

/** Longest agenda event Tali adds: a day. */
export const TALI_EVENT_MAX_MINUTES = 24 * 60;

/** Length of an agenda event when Tali is not told. */
export const TALI_EVENT_DEFAULT_MINUTES = 60;
