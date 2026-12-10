import DOMPurify from 'dompurify';
import { Marked, type Tokens } from 'marked';

import { isInAppPath } from './in-app-path';

/**
 * Markdown of Tali's answers (docs/architecture/tali-agent.md §7.6).
 *
 * An answer is written by a model that reads untrusted data (job offers from
 * the web, notes, CVs), so it is untrusted too:
 * - raw HTML in the Markdown is shown as text, never parsed;
 * - only a closed list of tags survives DOMPurify;
 * - only the app's own paths (`/…`) stay clickable. An external link becomes
 *   text with its domain, so a model misled by a data block cannot make the
 *   user open `https://x/?d=<CV>`.
 */

const ALLOWED_TAGS = [
  'p',
  'br',
  'strong',
  'em',
  'ul',
  'ol',
  'li',
  'code',
  'pre',
  'h3',
  'h4',
  'blockquote',
  'a',
];

const LINK_REL = 'noopener noreferrer nofollow';

const escapeHtml = (text: string) =>
  text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

/** An app path: `/notes`, not `//host` (protocol-relative) nor `/\host`. */
export const isInternalPath = (href: string): boolean => isInAppPath(href);

const domainOf = (href: string): string | null => {
  try {
    const url = new URL(href);
    return url.protocol === 'http:' || url.protocol === 'https:'
      ? url.hostname
      : null;
  } catch {
    return null;
  }
};

const marked = new Marked({
  gfm: true,
  breaks: true,
  renderer: {
    // Raw HTML from the model is text, not markup.
    html({ text }) {
      return escapeHtml(text);
    },
    heading({ tokens, depth }) {
      const tag = depth <= 3 ? 'h3' : 'h4';
      return `<${tag}>${this.parser.parseInline(tokens)}</${tag}>\n`;
    },
    link({ href, tokens, autolink }: Tokens.Link) {
      const label = this.parser.parseInline(tokens);
      if (isInternalPath(href)) {
        return `<a href="${escapeHtml(href)}">${label}</a>`;
      }
      const domain = domainOf(href);
      if (!domain) return label;
      // An autolink's label is the address itself: its domain is enough.
      return autolink ? escapeHtml(domain) : `${label} (${escapeHtml(domain)})`;
    },
    image({ text }) {
      return escapeHtml(text);
    },
    hr() {
      return '';
    },
    checkbox() {
      return '';
    },
    del({ tokens }) {
      return this.parser.parseInline(tokens);
    },
    // No table tags: one line per row, cells separated by a middle dot.
    table(token) {
      const row = (cells: Tokens.TableCell[]) =>
        cells.map((c) => this.parser.parseInline(c.tokens)).join(' · ');
      return `<p>${[row(token.header), ...token.rows.map(row)].join('<br>')}</p>\n`;
    },
  },
});

// Every link left after sanitising gets the same `rel`, set here rather than
// kept from the HTML. The hook only lives during Tali's own call.
const setLinkRel = (node: Element) => {
  if (node.tagName === 'A') node.setAttribute('rel', LINK_REL);
};

/** Renders an answer's Markdown to sanitised HTML. */
export const renderTaliMarkdown = (markdown: string): string => {
  const html = marked.parse(markdown, { async: false });
  DOMPurify.addHook('afterSanitizeAttributes', setLinkRel);
  try {
    return DOMPurify.sanitize(html, {
      ALLOWED_TAGS,
      ALLOWED_ATTR: ['href'],
      ALLOWED_URI_REGEXP: /^\/(?![/\\])/,
    });
  } finally {
    DOMPurify.removeHook('afterSanitizeAttributes', setLinkRel);
  }
};

/**
 * Splits an answer that is still streaming: the finished paragraphs, to render
 * as Markdown, and the paragraph being written, to show as plain text so a
 * half-written `**` or list does not flicker. A code block still open stays
 * in the plain part until its closing fence arrives.
 */
export const splitStreamingMarkdown = (
  text: string,
): { done: string; tail: string } => {
  let cut = text.lastIndexOf('\n\n');
  if (cut === -1) return { done: '', tail: text };
  let done = text.slice(0, cut);
  const fences = done.match(/^ {0,3}(```|~~~)/gm)?.length ?? 0;
  if (fences % 2 === 1) {
    const lines = [...done.matchAll(/^ {0,3}(```|~~~)/gm)];
    cut = lines[lines.length - 1].index ?? 0;
    done = text.slice(0, cut);
  }
  return { done: done.trimEnd(), tail: text.slice(cut).replace(/^\n+/, '') };
};
