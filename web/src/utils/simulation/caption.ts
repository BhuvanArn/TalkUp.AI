import type { WordReveal } from '@/hooks/simulation/useWordReveal';
import { splitWords } from '@/utils/aiSpeechPayload';

/** One sentence of the recruiter, cut where the voice is. */
export interface Caption {
  said: string;
  /** What is not said yet: it holds its place. */
  unsaid: string;
}

/**
 * A dot after these words does not end the sentence ("M. Durand"). Copied from
 * `ai/microservices/speech-to-speech/engine/reply_stream.py`.
 */
const ABBREVIATION =
  /(?:^|[\s('’«"])(?:mm?|mmes?|mlle|dr|pr|me|ste?|cf|ex|p|n|vs)\.$/i;
/**
 * Nor does it after an initial ("J. Dupont"). A sentence that ends on a single
 * capital ("en C.") then keeps the next one with it: longer, but whole.
 */
const INITIAL = /(?:^|[\s('’«"-])\p{Lu}\.$/u;

/** The sentences of a spoken text. Joined, they keep its words. */
function splitSentences(text: string): string[] {
  const sentences: string[] = [];
  for (const part of text
    .trim()
    .replace(/([.!?…](?:\s?[»”"])?)\s+(?=[«“"\p{Lu}\d])/gu, '$1\n')
    .split('\n')) {
    const last = sentences.length - 1;
    if (
      last >= 0 &&
      (ABBREVIATION.test(sentences[last]) || INITIAL.test(sentences[last]))
    ) {
      sentences[last] = `${sentences[last]} ${part}`;
    } else {
      sentences.push(part);
    }
  }
  return sentences;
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

/** What stays while the candidate answers: the question, or the last words. */
function keptSentence(text: string): Caption {
  const sentences = splitSentences(text).reverse();
  const kept = sentences.find((one) => one.includes('?')) ?? sentences[0];
  return { said: keepMarks(kept), unsaid: '' };
}

/**
 * The recruiter's words under the video (pistes simulation-sous-titres, B):
 * the sentence being said, word by word, then the question while the candidate
 * answers. Null before the first words.
 */
export function captionOf(
  /** The turn being spoken, null once it is over. */
  reveal: WordReveal | null,
  /** The recruiter's last turn, as the transcript has it. */
  lastReply: string | null,
): Caption | null {
  if (reveal) return currentSentence(reveal.text, reveal.shown);
  return lastReply?.trim() ? keptSentence(lastReply) : null;
}
