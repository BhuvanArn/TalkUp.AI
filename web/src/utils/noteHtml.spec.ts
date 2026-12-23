import { describe, expect, it } from 'vitest';

import { isNoteBlank, readOnlyNoteHtml } from './noteHtml';

describe('readOnlyNoteHtml', () => {
  it('keeps the text and its structure', () => {
    const html =
      '<h2>Plan</h2><ul><li><p><strong>Six</strong> weeks</p></li></ul>';
    expect(readOnlyNoteHtml(html)).toBe(html);
  });

  it.each([
    ['a link', '<p>See <a href="https://x.test">the offer</a></p>'],
    [
      'an image map',
      '<p>See the offer<map><area href="https://x.test"></map></p>',
    ],
    ['a script', '<p>See the offer<img src="x" onerror="alert(1)"></p>'],
    [
      'a video',
      '<p>See the offer<video src="https://x.test" autoplay></video></p>',
    ],
    [
      'a drawing',
      '<p>See the offer<svg><image href="https://x.test"/></svg></p>',
    ],
    ['a field', '<p>See the offer<textarea></textarea><input></p>'],
    [
      'a style',
      '<p style="font-size:72px;color:#000" class="fixed" id="root">See the offer</p>',
    ],
  ])('drops %s, not the words around it', (_, html) => {
    expect(readOnlyNoteHtml(html)).toBe('<p>See the offer</p>');
  });

  it('keeps the number a list resumes from', () => {
    const html = '<ol start="3"><li><p>Third</p></li></ol>';
    expect(readOnlyNoteHtml(html)).toBe(html);
  });

  it('keeps the state of a checklist item', () => {
    expect(
      readOnlyNoteHtml(
        '<ul data-type="taskList"><li data-checked="true" data-type="taskItem"><label><input type="checkbox" checked="checked"><span></span></label><div><p>Done</p></div></li></ul>',
      ),
    ).toBe(
      '<ul data-type="taskList"><li data-checked="true" data-type="taskItem"><div><p>Done</p></div></li></ul>',
    );
  });
});

describe('isNoteBlank', () => {
  it.each([null, undefined, '', '  ', '<p></p>', '<p><br></p>'])(
    'is true for %j',
    (content) => expect(isNoteBlank(content)).toBe(true),
  );

  it('is false once there is text', () => {
    expect(isNoteBlank('<p>a</p>')).toBe(false);
  });
});
