/**
 * Longest job offer a user may paste, in characters. A long offer is 5 to 8
 * thousand characters; the LLM only reads the first MAX_LLM_INPUT_CHARS of
 * it anyway. The cap keeps the JSON body well under the parser's 100 kB.
 */
export const MAX_OFFER_TEXT_CHARS = 15000;

/** Minimum text a job offer (PDF or pasted) must hold before it is worth an LLM call. */
export const MIN_OFFER_TEXT_CHARS = 80;

// Line breaks other than \n: vertical tab, form feed (a page break in text
// copied from a PDF), next line, line and paragraph separators.
// Keep in sync with web/src/services/applications/offer-text.ts.
// oxlint-disable-next-line no-control-regex -- removing them is the point
const OTHER_LINE_BREAKS = /[\u000B\u000C\u0085\u2028\u2029]/g;

// C0 and C1 control characters except tab and line feed (the line breaks
// above are already \n), plus the invisible format characters a copy from a
// web page or a mail carries along: zero-width space, LRM/RLM, bidi
// embeddings, overrides and isolates, word joiner and invisible operators,
// BOM. ZWNJ and ZWJ (U+200C, U+200D) stay: Persian and Urdu words and
// composed emoji need them. Escapes only, so the source shows no invisible
// character (Trojan Source).
// Keep in sync with web/src/services/applications/offer-text.ts.
const INVISIBLE_CHARS =
  // oxlint-disable-next-line no-control-regex -- removing them is the point
  /[\u0000-\u0008\u000E-\u001F\u007F-\u0084\u0086-\u009F\u200B\u200E\u200F\u202A-\u202E\u2060-\u2064\u2066-\u2069\uFEFF]/g;

/**
 * Cleans text a user pasted (a job offer copied from a mail or a page) before
 * it goes into an LLM prompt: one kind of line break, no control or invisible
 * characters, no-break and other unusual spaces as plain spaces, no trailing
 * spaces, at most one blank line in a row. It does not strip markup: the text
 * is never rendered as HTML, only read by the LLM.
 */
export function cleanPastedText(text: string): string {
  return text
    .normalize("NFC")
    .replace(/\r\n?/g, "\n")
    .replace(OTHER_LINE_BREAKS, "\n")
    .replace(INVISIBLE_CHARS, "")
    .replace(/[^\S\n]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
