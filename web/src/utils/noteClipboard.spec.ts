import { describe, expect, it } from 'vitest';

import { noteCopy } from './noteClipboard';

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

  it('keeps each line of a list item apart, under its text', () => {
    const { text } = noteCopy(
      'Qonto',
      '<ul><li><p>Dire<br>merci</p><blockquote><p>Un</p><p>Deux</p></blockquote></li></ul>',
    );

    expect(text).toBe('Qonto\n\n- Dire\n  merci\n  Un\n  Deux');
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
