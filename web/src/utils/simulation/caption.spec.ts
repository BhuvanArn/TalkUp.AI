import { splitWords } from '@/utils/aiSpeechPayload';
import { describe, expect, it } from 'vitest';

import { captionOf } from './caption';

/** The caption once the voice has said the first `shown` words. */
const spoken = (text: string, shown: number) =>
  captionOf({ text, words: splitWords(text), shown }, text);

const kept = (lastReply: string) => captionOf(null, lastReply)?.said;

describe('captionOf', () => {
  it('is empty before the recruiter’s first words', () => {
    expect(captionOf(null, null)).toBeNull();
    expect(captionOf(null, ' ')).toBeNull();
  });

  it('shows one sentence at a time, word by word with the voice', () => {
    const text = 'Merci Camille. Et ensuite ?';
    expect(spoken(text, 0)).toEqual({ said: '', unsaid: 'Merci Camille.' });
    expect(spoken(text, 1)).toEqual({ said: 'Merci', unsaid: ' Camille.' });
    expect(spoken(text, 2)).toEqual({ said: 'Merci Camille.', unsaid: '' });
    expect(spoken(text, 3)).toEqual({
      said: 'Et',
      unsaid: ' ensuite\u00a0?',
    });
    expect(spoken(text, 5)).toEqual({
      said: 'Et ensuite\u00a0?',
      unsaid: '',
    });
  });

  it('does not end a sentence on an abbreviation', () => {
    expect(spoken('Je suis M. Durand, recruteur.', 3)).toEqual({
      said: 'Je suis M.',
      unsaid: ' Durand, recruteur.',
    });
    expect(kept('Bien. Qui a convaincu M. Durand ?')).toBe(
      'Qui a convaincu M. Durand\u00a0?',
    );
    expect(kept('Bien. Chez J. Dupont, que faisiez-vous ?')).toBe(
      'Chez J. Dupont, que faisiez-vous\u00a0?',
    );
  });

  it('keeps the question, over the words that follow it', () => {
    expect(kept('Merci. Et ensuite ?')).toBe('Et ensuite\u00a0?');
    expect(kept('Bien. Quel projet ? Prenez votre temps.')).toBe(
      'Quel projet\u00a0?',
    );
  });

  it('keeps the last sentence when nothing is asked', () => {
    expect(kept('Bonjour Camille. Parlez-moi de vous.')).toBe(
      'Parlez-moi de vous.',
    );
  });
});
