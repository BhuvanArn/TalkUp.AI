import DOMPurify from 'dompurify';

/** What the note editor can write. */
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
  'a',
];

/**
 * `data-type` and `data-checked`: the checklists, drawn by
 * `rich-text-editor.css`.
 */
const ALLOWED_ATTR = ['start', 'data-type', 'data-checked', 'href'];

const SAFE_LINK = /^(?:https?|mailto|tel):/i;

/**
 * The HTML of a note written by a stranger, for the public page. Its text and
 * structure only: with the author's own styles it could draw over the page or
 * load something from elsewhere, and a colour chosen in the light theme can be
 * unreadable in the dark one. Links open apart and vouch for nothing.
 */
export const sharedNoteHtml = (content: string): string => {
  const fragment = DOMPurify.sanitize(content, {
    ALLOWED_TAGS,
    ALLOWED_ATTR,
    ALLOW_DATA_ATTR: false,
    ALLOW_ARIA_ATTR: false,
    RETURN_DOM_FRAGMENT: true,
  });

  fragment.querySelectorAll('a').forEach((link) => {
    if (!SAFE_LINK.test(link.getAttribute('href') ?? '')) {
      link.removeAttribute('href');
      return;
    }
    link.target = '_blank';
    link.rel = 'noopener noreferrer nofollow ugc';
  });

  const holder = document.createElement('div');
  holder.append(fragment);
  return holder.innerHTML;
};

/** Whether a note has no text: the editor saves an emptied one as `<p></p>`. */
export const isSharedNoteBlank = (content: string): boolean =>
  content.replace(/<[^>]*>/g, '').trim() === '';
