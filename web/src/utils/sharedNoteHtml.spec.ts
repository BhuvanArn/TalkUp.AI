import { describe, expect, it } from 'vitest';

import { isSharedNoteBlank, sharedNoteHtml } from './sharedNoteHtml';

describe('sharedNoteHtml (#377)', () => {
  it('keeps the text, the structure and the state of a checklist', () => {
    const html =
      '<h2>Sur le poste</h2><ol start="3"><li><p><strong>Go</strong></p></li></ol>' +
      '<ul data-type="taskList"><li data-checked="true" data-type="taskItem"><div><p>Relire</p></div></li></ul>';

    expect(sharedNoteHtml(html)).toBe(html);
  });

  it.each([
    ['a style', '<p style="position:fixed;inset:0">x</p>'],
    [
      'a colour that hides more',
      '<p><mark data-color="red;position:fixed;background:url(https://evil.test/x)" style="position:fixed">x</mark></p>',
    ],
    ['a class', '<p class="fixed inset-0 z-50">x</p>'],
    [
      'an image',
      '<p>x<img src="https://evil.test/x.png" onerror="alert(1)"></p>',
    ],
    [
      'a field',
      '<form action="https://evil.test"><p>x<input type="password"></p></form>',
    ],
    ['a script', '<p>x</p><script>alert(1)</script>'],
    ['a frame', '<p>x</p><iframe src="https://evil.test"></iframe>'],
  ])('drops %s', (_name, html) => {
    const shown = sharedNoteHtml(html);

    expect(shown.replace(/<\/?mark>/g, '')).toBe('<p>x</p>');
  });

  it('opens the links apart, and only those that lead to a page or a person', () => {
    const holder = document.createElement('div');
    holder.innerHTML = sharedNoteHtml(
      '<p><a href="https://qonto.com/jobs" target="_self" rel="opener">offre</a>' +
        '<a href="javascript:alert(1)">js</a><a href="/logout">ici</a></p>',
    );
    const [offer, js, here] = holder.querySelectorAll('a');

    expect(offer).toHaveAttribute('href', 'https://qonto.com/jobs');
    expect(offer).toHaveAttribute('target', '_blank');
    expect(offer.rel.split(' ')).toEqual(
      expect.arrayContaining(['noopener', 'noreferrer', 'nofollow']),
    );
    expect(js).not.toHaveAttribute('href');
    expect(here).not.toHaveAttribute('href');
  });

  it('knows an empty note', () => {
    expect(isSharedNoteBlank('')).toBe(true);
    expect(isSharedNoteBlank('<p></p>')).toBe(true);
    expect(isSharedNoteBlank('<p>a</p>')).toBe(false);
  });
});
