import type { WordReveal } from '@/hooks/simulation/useWordReveal';
import { Fragment } from 'react';

interface RevealingTextProps {
  reveal: WordReveal;
}

/**
 * The recruiter's turn as she speaks it: words not yet said are placeholder
 * bars of their own width, so the turn keeps its final height, and each word
 * comes out of its bar when it is heard. Screen readers get the full text once.
 */
const RevealingText = ({ reveal }: RevealingTextProps) => (
  <>
    <span className="sr-only select-none">{reveal.text}</span>
    <span aria-hidden="true" data-testid="revealing-text">
      {reveal.words.map((word, index) => (
        <Fragment key={index}>
          {index > 0 && ' '}
          <span
            data-revealed={index < reveal.shown}
            className={
              index < reveal.shown
                ? 'rounded-sm motion-safe:animate-[word-in_160ms_ease-out]'
                : 'bg-border rounded-sm text-transparent select-none'
            }
          >
            {word}
          </span>
        </Fragment>
      ))}
    </span>
  </>
);

export default RevealingText;
