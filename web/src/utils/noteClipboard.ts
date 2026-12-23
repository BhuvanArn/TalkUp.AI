/** A note as it goes to another app: with its formatting, and without. */
export interface NoteCopy {
  html: string;
  text: string;
}

const isChecked = (item: Element) =>
  item.getAttribute('data-checked') === 'true';

const inlineText = (element: Element): string => {
  const copy = element.cloneNode(true) as Element;
  copy.querySelectorAll('br').forEach((br) => br.replaceWith('\n'));
  return copy.textContent ?? '';
};

/** Its own text, and the lists under it. */
const itemLines = (item: Element, mark: string, indent: string): string[] => {
  const lines: string[] = [];
  const read = (parent: Element) => {
    for (const child of parent.children) {
      if (child.matches('label')) continue;
      if (child.matches('div')) {
        read(child);
      } else if (child.matches('ul, ol')) {
        lines.push(...blockLines(child, `${indent}  `));
      } else {
        const lead = lines.length === 0 ? `${indent}${mark}` : `${indent} `;
        lines.push(`${lead} ${inlineText(child)}`);
      }
    }
  };
  read(item);
  return lines;
};

const blockLines = (block: Element, indent = ''): string[] => {
  if (block.matches('ul, ol')) {
    const isTasks = block.getAttribute('data-type') === 'taskList';
    const start = Number(block.getAttribute('start') ?? 1);
    return [...block.children].flatMap((item, index) => {
      let mark = '-';
      if (isTasks) mark = isChecked(item) ? '☑' : '☐';
      else if (block.matches('ol')) mark = `${start + index}.`;
      return itemLines(item, mark, indent);
    });
  }
  if (block.matches('blockquote')) {
    return [...block.children].flatMap((child) => blockLines(child, indent));
  }
  if (block.matches('hr')) return ['---'];
  if (block.matches('h1, h2, h3')) return ['', inlineText(block)];
  return [`${indent}${inlineText(block)}`];
};

/**
 * A note ready to paste elsewhere. The boxes of a checklist become characters:
 * Word, Notion or an e-mail drop the fields, and with them what is done.
 */
export const noteCopy = (title: string, content: string): NoteCopy => {
  const { body } = new DOMParser().parseFromString(content, 'text/html');
  const lines = [...body.children].flatMap((block) => blockLines(block));
  if (lines[0] !== '') lines.unshift('');
  const text = [title, ...lines].join('\n').trimEnd();

  body.querySelectorAll('ul[data-type="taskList"] > li').forEach((item) => {
    item.querySelector(':scope > label')?.remove();
    const first = item.querySelector('p') ?? item;
    first.prepend(isChecked(item) ? '☑ ' : '☐ ');
  });
  const heading = document.createElement('h1');
  heading.textContent = title;
  body.prepend(heading);

  return { html: body.innerHTML, text };
};

/** Copies both forms, or the text alone where the browser takes only that. */
export const copyNote = async ({ html, text }: NoteCopy): Promise<void> => {
  if (typeof ClipboardItem === 'undefined' || !navigator.clipboard?.write) {
    await navigator.clipboard.writeText(text);
    return;
  }
  await navigator.clipboard.write([
    new ClipboardItem({
      'text/html': new Blob([html], { type: 'text/html' }),
      'text/plain': new Blob([text], { type: 'text/plain' }),
    }),
  ]);
};
