/**
 * A pasted job offer, as the server reads it. Bounds: under the minimum there
 * is not enough to analyze, over the maximum the request is refused (both in
 * server/src/common/utils/pastedText.ts).
 */
export const OFFER_TEXT_MIN_CHARS = 80;
export const OFFER_TEXT_MAX_CHARS = 15000;
/** The LLM reads only this much of an offer (the server's MAX_LLM_INPUT_CHARS). */
export const OFFER_TEXT_ANALYZED_CHARS = 8000;

// The same classes as cleanPastedText in
// server/src/common/utils/pastedText.ts: keep both in sync.
// oxlint-disable-next-line no-control-regex -- removing them is the point
const OTHER_LINE_BREAKS = /[\u000B\u000C\u0085\u2028\u2029]/g;
const INVISIBLE_CHARS =
  // oxlint-disable-next-line no-control-regex -- removing them is the point
  /[\u0000-\u0008\u000E-\u001F\u007F-\u0084\u0086-\u009F\u200B\u200E\u200F\u202A-\u202E\u2060-\u2064\u2066-\u2069\uFEFF]/g;

/**
 * The text the server analyzes, cleaned the same way: NFC, one kind of line
 * break, no control or invisible characters (ZWNJ and ZWJ kept), single
 * spaces, at most one blank line, trimmed. The web uses its length so Next
 * opens exactly when the server will accept the text.
 */
export function cleanOfferText(text: string): string {
  return text
    .normalize('NFC')
    .replace(/\r\n?/g, '\n')
    .replace(OTHER_LINE_BREAKS, '\n')
    .replace(INVISIBLE_CHARS, '')
    .replace(/[^\S\n]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
