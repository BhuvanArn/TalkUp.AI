import { describe, expect, it } from 'vitest';

import {
  isInternalPath,
  renderTaliMarkdown,
  splitStreamingMarkdown,
  taliAnswerClipboardHtml,
  taliAnswerText,
} from './taliMarkdown';

describe('taliAnswerText', () => {
  const textOf = (markdown: string) =>
    taliAnswerText(renderTaliMarkdown(markdown));

  it('reads as the answer shows: no Markdown marks, paragraphs apart', () => {
    expect(textOf('### Plan\n\n**Bold** and *em*, `code`.\n\nNext.')).toBe(
      'Plan\n\nBold and em, code.\n\nNext.',
    );
  });

  it('keeps an external link as its text and domain, never its address', () => {
    const text = textOf(
      'Read [this guide](https://evil.example/?d=secret) or https://x.example/p?d=cv.',
    );
    expect(text).toBe('Read this guide (evil.example) or x.example.');
  });

  it('keeps an app link as its text', () => {
    expect(textOf('See [your notes](/notes).')).toBe('See your notes.');
  });

  it('marks list items, numbers them and indents nested ones', () => {
    expect(textOf('- one\n- two\n  - deep\n\n1. first\n2. second')).toBe(
      '- one\n- two\n  - deep\n\n1. first\n2. second',
    );
  });

  it('keeps loose list items and line breaks inside them', () => {
    expect(textOf('1. first\n   more\n\n2. second')).toBe(
      '1. first\n   more\n2. second',
    );
  });

  it('keeps a code block as written and quotes a blockquote', () => {
    expect(
      textOf('```\nlet a = 1;\n  a++;\n```\n\n> quoted\n> again\n\n> two'),
    ).toBe('let a = 1;\n  a++;\n\n> quoted\n> again\n\n> two');
  });

  it('keeps a quoted code block in one quote, blank lines included', () => {
    expect(textOf('> ```\n> a\n>\n> b\n> ```')).toBe('> a\n>\n> b');
  });

  it('keeps a flattened table one line per row', () => {
    expect(textOf('| a | b |\n|---|---|\n| 1 | 2 |')).toBe('a · b\n1 · 2');
  });

  it('copies a <br> written in a table cell as a line break', () => {
    expect(
      textOf(
        '| Step | Detail |\n|---|---|\n| 1 | Read<br>Then **ask<br/>why** |',
      ),
    ).toBe('Step · Detail\n1 · Read\nThen ask\nwhy');
  });

  it('is empty for an empty answer', () => {
    expect(taliAnswerText('')).toBe('');
  });
});

describe('taliAnswerClipboardHtml', () => {
  it('makes app links absolute and keeps the formatting', () => {
    const html = taliAnswerClipboardHtml(
      renderTaliMarkdown('**See** [your notes](/notes).'),
      'https://app.example',
    );
    expect(html).toContain('<strong>See</strong>');
    expect(html).toContain('href="https://app.example/notes"');
  });

  it('carries no external address', () => {
    const html = taliAnswerClipboardHtml(
      renderTaliMarkdown('Read [this guide](https://evil.example/?d=secret).'),
      'https://app.example',
    );
    expect(html).not.toContain('secret');
    expect(html).toContain('this guide (evil.example)');
  });

  it('drops any address that is not an app path, even from raw HTML', () => {
    const html = taliAnswerClipboardHtml(
      '<a href="https://evil.example/?d=1">a</a><a href="//evil.example">b</a><a href="/notes">c</a>',
      'https://app.example',
    );
    expect(html).not.toContain('evil.example');
    expect(html).toContain('href="https://app.example/notes"');
  });
});

describe('renderTaliMarkdown', () => {
  it('renders the allowed formatting', () => {
    const html = renderTaliMarkdown(
      '### Plan\n\n**Bold** and *em*, `code`.\n\n- one\n- two\n\n1. first\n\n> quoted\n\n```\nlet a = 1;\n```',
    );
    expect(html).toContain('<h3>Plan</h3>');
    expect(html).toContain('<strong>Bold</strong>');
    expect(html).toContain('<em>em</em>');
    expect(html).toContain('<code>code</code>');
    expect(html).toContain('<ul>');
    expect(html).toContain('<ol>');
    expect(html).toContain('<blockquote>');
    expect(html).toContain('<pre><code>let a = 1;');
  });

  it('keeps headings small: h1 and h2 become h3, deeper ones h4', () => {
    expect(renderTaliMarkdown('# Big')).toBe('<h3>Big</h3>\n');
    expect(renderTaliMarkdown('##### Deep')).toBe('<h4>Deep</h4>\n');
  });

  it('shows raw HTML as text, never as markup', () => {
    const html = renderTaliMarkdown(
      'Hi <img src=x onerror="alert(1)"> <script>alert(1)</script>',
    );
    expect(html).not.toContain('<img');
    expect(html).not.toContain('<script');
    expect(html).toContain('&lt;img');
  });

  it('keeps an app path as a link, with a safe rel', () => {
    const html = renderTaliMarkdown('See [your notes](/notes).');
    expect(html).toContain(
      '<a href="/notes" rel="noopener noreferrer nofollow">your notes</a>',
    );
  });

  it('turns an external link into text with its domain', () => {
    const html = renderTaliMarkdown(
      'Read [this guide](https://evil.example/?d=secret).',
    );
    expect(html).not.toContain('<a');
    expect(html).not.toContain('secret');
    expect(html).toContain('this guide (evil.example)');
  });

  it('shows an autolink as its domain only', () => {
    const html = renderTaliMarkdown('Go to https://evil.example/path?d=cv now');
    expect(html).not.toContain('<a');
    expect(html).toContain('evil.example');
    expect(html).not.toContain('d=cv');
  });

  it('drops links that are neither web nor app paths', () => {
    expect(renderTaliMarkdown('[x](javascript:alert(1))')).not.toContain(
      'javascript',
    );
    expect(renderTaliMarkdown('[x](//evil.example)')).not.toContain('<a');
  });

  it('shows an image as its alt text', () => {
    const html = renderTaliMarkdown('![a chart](https://evil.example/x.png)');
    expect(html).not.toContain('<img');
    expect(html).toContain('a chart');
  });

  it('flattens a table into lines', () => {
    const html = renderTaliMarkdown('| a | b |\n|---|---|\n| 1 | 2 |');
    expect(html).not.toContain('<table');
    expect(html).toContain('a · b<br>1 · 2');
  });

  it('breaks the line at a <br>, <br/> or <br /> written in a table cell', () => {
    const html = renderTaliMarkdown(
      '| a | b |\n|---|---|\n| x<br>y | **p<BR/>q** r<br />s |',
    );
    expect(html).toBe(
      '<p>a · b<br>x<br>y · <strong>p<br>q</strong> r<br>s</p>\n',
    );
    expect(html).not.toContain('&lt;br');
  });

  it('keeps any other raw HTML in a table cell as text', () => {
    const html = renderTaliMarkdown(
      '| a |\n|---|\n| <b>bold</b> <br class="x"> <img src=x onerror=alert(1)> |',
    );
    expect(html).toContain('&lt;b&gt;bold&lt;/b&gt;');
    expect(html).toContain('&lt;br class="x"&gt;');
    expect(html).toContain('&lt;img');
    expect(html).not.toContain('<b>');
    expect(html).not.toContain('<img');
  });

  it('keeps a <br> outside a table as text', () => {
    const html = renderTaliMarkdown('one<br>two\n\n<br>');
    expect(html).toContain('one&lt;br&gt;two');
    expect(html).toContain('&lt;br&gt;');
    expect(html).not.toMatch(/one<br>two/);
  });

  it('drops rules and strikes', () => {
    const html = renderTaliMarkdown('one\n\n---\n\n~~two~~');
    expect(html).not.toContain('<hr');
    expect(html).not.toContain('<del');
    expect(html).toContain('two');
  });
});

describe('isInternalPath', () => {
  it('accepts app paths only', () => {
    expect(isInternalPath('/applications')).toBe(true);
    expect(isInternalPath('//evil.example')).toBe(false);
    expect(isInternalPath('/\\evil.example')).toBe(false);
    expect(isInternalPath('https://talkup.ai/x')).toBe(false);
  });
});

describe('splitStreamingMarkdown', () => {
  it('keeps the paragraph being written apart', () => {
    expect(splitStreamingMarkdown('One.\n\nTwo **bo')).toEqual({
      done: 'One.',
      tail: 'Two **bo',
    });
  });

  it('has nothing done before the first blank line', () => {
    expect(splitStreamingMarkdown('Just **one')).toEqual({
      done: '',
      tail: 'Just **one',
    });
  });

  it('keeps an open code block in the tail until it closes', () => {
    const text = 'Intro.\n\n```\ncode\n\nmore';
    expect(splitStreamingMarkdown(text)).toEqual({
      done: 'Intro.',
      tail: '```\ncode\n\nmore',
    });
    expect(splitStreamingMarkdown(`${text}\n\`\`\`\n\nAfter`).done).toContain(
      '```\ncode\n\nmore\n```',
    );
  });
});
