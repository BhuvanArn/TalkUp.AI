import { splitWords } from '@/utils/aiSpeechPayload';
import { useMemo } from 'react';

import { type SpeechReveal, useWordReveal } from './useWordReveal';

/** One sentence of the recruiter, cut where her voice is. */
export interface Caption {
  said: string;
  /** What she has not said yet: it holds its place. */
  unsaid: string;
}

/** The sentences of a spoken text. Joined, they keep its words. */
function splitSentences(text: string): string[] {
  return text
    .trim()
    .replace(/([.!?…](?:\s?[»”"])?)\s+(?=[«“"\p{Lu}\d])/gu, '$1\n')
    .split('\n');
}

/** French spacing: a mark never starts a line on its own. */
function keepMarks(text: string): string {
  return text.replace(/\s([?!:;»])/g, '\u00a0$1').replace(/«\s/g, '«\u00a0');
}

/** Cuts a sentence after its first `count` words. */
function cutAfter(sentence: string, count: number): Caption {
  let end = 0;
  const word = /\S+/g;
  for (let i = 0; i < count; i++) {
    if (!word.exec(sentence)) break;
    end = word.lastIndex;
  }
  return {
    said: keepMarks(sentence.slice(0, end)),
    unsaid: keepMarks(sentence.slice(end)),
  };
}

/** The sentence that holds the last word heard. */
function currentSentence(text: string, shown: number): Caption {
  const sentences = splitSentences(text);
  let start = 0;
  for (const sentence of sentences) {
    const count = splitWords(sentence).length;
    if (shown <= start + count) return cutAfter(sentence, shown - start);
    start += count;
  }
  return { said: keepMarks(sentences[sentences.length - 1]), unsaid: '' };
}

/** What stays while the candidate answers: her question, or her last words. */
function keptSentence(text: string): Caption {
  const sentences = splitSentences(text).reverse();
  const kept = sentences.find((one) => one.includes('?')) ?? sentences[0];
  return { said: keepMarks(kept), unsaid: '' };
}

/**
 * The recruiter's words under the video (pistes simulation-sous-titres, B):
 * the sentence she is saying, word by word, then her question while the
 * candidate answers. Null before her first words.
 */
export function useCaption(
  speechReveal: SpeechReveal | null,
  getAudioTime: () => number | null,
  /** Her last turn, as the transcript has it. */
  lastReply: string | null,
): Caption | null {
  // Follows the voice even with reduced motion, which only drops the word by
  // word: the whole reply, sent ahead of the voice, does not fit here.
  const reveal = useWordReveal(speechReveal, getAudioTime, {
    withReducedMotion: true,
  });
  const text = reveal?.text ?? lastReply;
  const shown = reveal?.shown ?? null;

  return useMemo(() => {
    if (!text?.trim()) return null;
    return shown === null ? keptSentence(text) : currentSentence(text, shown);
  }, [text, shown]);
}
