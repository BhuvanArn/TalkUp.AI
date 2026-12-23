import DOMPurify from 'dompurify';

/** What the note editor can write, less what could lead out of the page. */
const ALLOWED_TAGS = [
  'p',
  'br',
  'hr',
  'strong',
  'em',
  'u',
  's',
  'mark',
  'code',
  'pre',
  'h1',
  'h2',
  'h3',
  'blockquote',
  'ul',
  'ol',
  'li',
  'div',
];

/**
 * Where a numbered list starts, and the state of a checklist item, drawn by
 * `rich-text-editor.css`.
 */
const ALLOWED_ATTR = ['start', 'data-type', 'data-checked'];

/**
 * A note's HTML, to read beside something else: its text and structure only.
 * No link, image or field, and no colour, font or size of its own: they were
 * chosen for the page of the note, in the theme of that moment.
 */
export const readOnlyNoteHtml = (content: string): string =>
  DOMPurify.sanitize(content, {
    ALLOWED_TAGS,
    ALLOWED_ATTR,
    ALLOW_DATA_ATTR: false,
    ALLOW_ARIA_ATTR: false,
  });

/** Whether a note has no text: the editor saves an emptied one as `<p></p>`. */
export const isNoteBlank = (content: string | null | undefined): boolean =>
  !content || content.replace(/<[^>]*>/g, '').trim() === '';
