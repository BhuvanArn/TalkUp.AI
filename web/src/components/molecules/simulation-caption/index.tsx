import type { Caption } from '@/hooks/simulation/useCaption';

interface SimulationCaptionProps {
  /** Null before the recruiter's first words: the place is kept, empty. */
  caption: Caption | null;
}

/**
 * The recruiter's sentence between the video and the turn line (pistes
 * simulation-sous-titres, B). It holds room for two lines, three on a phone:
 * the video must not resize at every sentence. Not a live region: a screen
 * reader would speak over the recruiter.
 */
export default function SimulationCaption({ caption }: SimulationCaptionProps) {
  return (
    // The interview is held in French whatever the UI language.
    <p
      lang="fr"
      data-testid="simulation-caption"
      className="text-on-media mx-auto min-h-20 max-w-188 px-4 pt-3 text-center text-base leading-snug font-medium text-balance sm:min-h-17 sm:text-xl sm:leading-snug"
    >
      {caption?.said}
      <span className="invisible motion-reduce:visible">{caption?.unsaid}</span>
    </p>
  );
}
