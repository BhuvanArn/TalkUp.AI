/**
 * Longest job offer a user may paste, in characters. A long offer is 5 to 8
 * thousand characters; the LLM only reads the first MAX_LLM_INPUT_CHARS of
 * it anyway. The cap keeps the JSON body well under the parser's 100 kB.
 */
export const MAX_OFFER_TEXT_CHARS = 15000;

/** Minimum text a job offer (PDF or pasted) must hold before it is worth an LLM call. */
export const MIN_OFFER_TEXT_CHARS = 80;

// C0 and C1 control characters except tab (\t) and line feed (\n), plus the
// invisible format characters a copy from a web page or a mail carries along
// (zero-width spaces and joiners, bidi marks and overrides, BOM).
const INVISIBLE_CHARS =
  // eslint-disable-next-line no-control-regex
  /[\u0000-\u0008\u000B-\u001F\u007F-\u009F​-‏‪-‮⁠-⁤⁦-⁩﻿]/g;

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
    .replace(INVISIBLE_CHARS, "")
    .replace(/[^\S\n]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
