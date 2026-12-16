import DOMPurify from 'dompurify';
import { Marked, type Token, type Tokens } from 'marked';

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

/** A line break written as HTML: `<br>`, `<br/>` or `<br />`, and no other tag. */
const BR_TAG = /^<br\s*\/?>$/i;

/**
 * A table cell cannot hold a line break in Markdown, so models write `<br>`
 * there. In a cell, and only there, that exact tag becomes a real line break;
 * any other raw HTML stays text.
 */
const cellLineBreaks = (tokens: Token[]): Token[] =>
  tokens.map((token) => {
    if (token.type === 'html' && BR_TAG.test(token.raw.trim())) {
      return { type: 'br', raw: token.raw } satisfies Tokens.Br;
    }
    return 'tokens' in token && token.tokens
      ? ({ ...token, tokens: cellLineBreaks(token.tokens) } as Token)
      : token;
  });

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
    // No table tags: one line per row, cells separated by a middle dot. A
    // `<br>` written in a cell breaks the line there.
    table(token) {
      const row = (cells: Tokens.TableCell[]) =>
        cells
          .map((c) => this.parser.parseInline(cellLineBreaks(c.tokens)))
          .join(' · ');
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

// What « Copier » puts in the clipboard is built from the rendered HTML, not
// from the Markdown: the clipboard then holds what the answer shows, and an
// external link's full address, hidden on screen, does not come back there.

const BLOCK_TAGS = new Set(['P', 'H3', 'H4', 'PRE', 'UL', 'OL', 'BLOCKQUOTE']);

const parseHtml = (html: string): HTMLElement =>
  new DOMParser().parseFromString(html, 'text/html').body;

// Spaces and line breaks collapse as on screen; only `<br>` breaks a line.
const inlineText = (node: Node): string => {
  if (node.nodeType === Node.TEXT_NODE) {
    return (node.textContent ?? '').replace(/\s+/g, ' ');
  }
  if (!(node instanceof Element)) return '';
  if (node.tagName === 'BR') return '\n';
  return [...node.childNodes].map(inlineText).join('');
};

const tidy = (text: string) => text.replace(/[ \t]*\n[ \t]*/g, '\n').trim();

// `blank`: what an empty line gets. A list leaves it empty; a quote marks it,
// or a blank line inside a quoted code block would end the quote.
const prefixLines = (text: string, first: string, others: string, blank = '') =>
  text
    .split('\n')
    .map((line, i) => (i === 0 ? first + line : line ? others + line : blank))
    .join('\n');

const listText = (list: Element): string =>
  [...list.children]
    .filter((item) => item.tagName === 'LI')
    .map((item, i) => {
      const marker = list.tagName === 'OL' ? `${i + 1}. ` : '- ';
      const inner = blocksOf(item).join('\n');
      return prefixLines(inner, marker, ' '.repeat(marker.length));
    })
    .join('\n');

const blockText = (block: Element): string => {
  switch (block.tagName) {
    case 'PRE':
      return (block.textContent ?? '').replace(/\n$/, '');
    case 'UL':
    case 'OL':
      return listText(block);
    case 'BLOCKQUOTE':
      return blocksOf(block)
        .map((text) => prefixLines(text, '> ', '> ', '>'))
        .join('\n>\n');
    default:
      return tidy(inlineText(block));
  }
};

// The blocks of an element as text; loose inline content counts as a block.
function blocksOf(parent: Element): string[] {
  const blocks: string[] = [];
  let inline = '';
  const flush = () => {
    if (tidy(inline)) blocks.push(tidy(inline));
    inline = '';
  };
  for (const child of parent.childNodes) {
    if (child instanceof Element && BLOCK_TAGS.has(child.tagName)) {
      flush();
      blocks.push(blockText(child));
    } else {
      inline += inlineText(child);
    }
  }
  flush();
  return blocks.filter(Boolean);
}

/**
 * The plain text of an answer rendered by `renderTaliMarkdown`, as it reads
 * on screen: paragraphs apart, list items with `-` or their number, code
 * blocks as written, a link as its text.
 */
export const taliAnswerText = (html: string): string =>
  blocksOf(parseHtml(html)).join('\n\n');

/**
 * The same answer as HTML to paste into a mail or a document: the sanitised
 * markup, with app links made absolute so they still lead to the app.
 */
export const taliAnswerClipboardHtml = (html: string, origin: string) => {
  const body = parseHtml(html);
  for (const link of body.querySelectorAll('a[href]')) {
    const href = link.getAttribute('href') ?? '';
    if (isInternalPath(href)) link.setAttribute('href', origin + href);
    else link.removeAttribute('href');
  }
  return body.innerHTML;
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
