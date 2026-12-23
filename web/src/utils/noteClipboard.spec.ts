import { afterEach, describe, expect, it, vi } from 'vitest';

import { copyNote, noteCopy } from './noteClipboard';

const task = (text: string, checked: boolean, nested = '') =>
  `<li data-checked="${checked}" data-type="taskItem"><label><input type="checkbox"><span></span></label><div><p>${text}</p>${nested}</div></li>`;

describe('noteCopy (#377)', () => {
  it('keeps titles, lists and boxes readable as plain text', () => {
    const { text } = noteCopy(
      'Qonto',
      '<p>Le 3 janvier<br>à 10 h</p><h2>Questions</h2>' +
        '<ul><li><p>L’équipe ?</p><ul><li><p>Sa taille</p></li></ul></li></ul>' +
        '<ol start="2"><li><p>Deux</p></li><li><p>Trois</p></li></ol>' +
        `<ul data-type="taskList">${task('Relire', true)}${task('Préparer', false)}</ul>` +
        '<blockquote><p>Citation</p></blockquote><hr><p></p>',
    );

    expect(text).toBe(
      [
        'Qonto',
        '',
        'Le 3 janvier',
        'à 10 h',
        '',
        'Questions',
        '- L’équipe ?',
        '  - Sa taille',
        '2. Deux',
        '3. Trois',
        '☑ Relire',
        '☐ Préparer',
        'Citation',
        '---',
      ].join('\n'),
    );
  });

  it('puts one empty line after the title when the note opens on a heading', () => {
    expect(noteCopy('Qonto', '<h1>Questions</h1>').text).toBe(
      'Qonto\n\nQuestions',
    );
  });

  it('turns the boxes into characters in the formatted copy, nested ones too', () => {
    const nested = `<ul data-type="taskList">${task('Dedans', false)}</ul>`;
    const { html } = noteCopy(
      '<b>Qonto</b>',
      `<ul data-type="taskList">${task('Relire', true, nested)}</ul>`,
    );
    const holder = document.createElement('div');
    holder.innerHTML = html;

    // The title is text, whatever it contains.
    expect(holder.querySelector('h1')).toHaveTextContent('<b>Qonto</b>');
    expect(holder.querySelector('input, label')).toBeNull();
    expect([...holder.querySelectorAll('p')].map((p) => p.textContent)).toEqual(
      ['☑ Relire', '☐ Dedans'],
    );
  });
});

describe('copyNote (#377)', () => {
  const note = { html: '<h1>a</h1>', text: 'a' };
  const write = vi.fn();
  const writeText = vi.fn();
  const clipboard = (value: object) =>
    Object.defineProperty(navigator, 'clipboard', {
      value,
      configurable: true,
    });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  });

  it('copies both forms', async () => {
    vi.stubGlobal(
      'ClipboardItem',
      class {
        constructor(public items: Record<string, Blob>) {}
      },
    );
    clipboard({ write, writeText });
    await copyNote(note);

    const [[item]] = write.mock.calls[0];
    expect(Object.keys(item.items)).toEqual(['text/html', 'text/plain']);
    expect(writeText).not.toHaveBeenCalled();
  });

  it('copies the text where the browser takes nothing else', async () => {
    vi.stubGlobal('ClipboardItem', undefined);
    clipboard({ writeText });
    await copyNote(note);

    expect(writeText).toHaveBeenCalledWith('a');
  });
});
