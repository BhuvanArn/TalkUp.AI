import { describe, expect, it } from 'vitest';

import { splitAnswer } from './split-answer';

const flagged = (text: string, words: string[]) =>
  splitAnswer(text, words)
    .segments.filter((segment) => segment.flagged)
    .map((segment) => segment.text);

describe('splitAnswer', () => {
  it('flags whole words only, whatever their case', () => {
    const text = 'Bonjour. Euh, bon, le taux a monté.';

    expect(flagged(text, ['bon', 'euh'])).toEqual(['Euh', 'bon']);
    expect(splitAnswer(text, ['bon', 'euh']).found).toEqual(['euh', 'bon']);
  });

  it('does not report a word the analyzer only matched inside another', () => {
    expect(splitAnswer('Bonjour.', ['bon'])).toEqual({
      segments: [{ text: 'Bonjour.', flagged: false }],
      found: [],
    });
  });

  it('prefers the longest expression and matches typographic apostrophes', () => {
    expect(
      flagged('Du coup, j’avoue.', ['coup', 'du coup', "j'avoue"]),
    ).toEqual(['Du coup', 'j’avoue']);
  });

  it('keeps the whole answer in order', () => {
    const text = 'Alors, en fait, voilà.';

    expect(
      splitAnswer(text, ['en fait', 'voilà'])
        .segments.map((segment) => segment.text)
        .join(''),
    ).toBe(text);
  });

  it('leaves an answer without flagged words untouched', () => {
    expect(splitAnswer('Oui.', []).segments).toEqual([
      { text: 'Oui.', flagged: false },
    ]);
  });
});
