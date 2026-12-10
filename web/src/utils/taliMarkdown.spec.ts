import { describe, expect, it } from 'vitest';

import {
  isInternalPath,
  renderTaliMarkdown,
  splitStreamingMarkdown,
} from './taliMarkdown';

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
