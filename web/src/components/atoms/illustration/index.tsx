import bubbles from '@/assets/illustrations/bubbles.svg';
import chart from '@/assets/illustrations/chart.svg';
import cv from '@/assets/illustrations/cv.svg';
import microDark from '@/assets/illustrations/micro-dark.svg';
import micro from '@/assets/illustrations/micro.svg';
import noteSearch from '@/assets/illustrations/note-search.svg';
import note from '@/assets/illustrations/note.svg';
import path from '@/assets/illustrations/path.svg';

const SOURCES = {
  bubbles: { light: bubbles },
  chart: { light: chart },
  cv: { light: cv },
  path: { light: path },
  micro: { light: micro, dark: microDark },
  note: { light: note },
  'note-search': { light: noteSearch },
} as const satisfies Record<string, { light: string; dark?: string }>;

export type IllustrationName = keyof typeof SOURCES;

interface IllustrationProps {
  name: IllustrationName;
  /** Width in pixels: 120 on a page, 96 inside a card, 160 on a full panel. */
  size?: 96 | 120 | 160;
  /** Placement, or a smaller box on phones (`size-18 lg:size-24`). */
  className?: string;
}

/** The CV is a white sheet: on a light surface it needs an edge. */
const CV_EDGE =
  '[filter:drop-shadow(0_0_1px_var(--color-border-input))] [.dark_&]:[filter:none]';

/**
 * Illustration
 *
 * A drawing of the illustration kit (Figma, "Kit d'illustrations"), for the
 * moments that matter: an empty screen, a blocker, a success, the steps of the
 * landing, the side panel of the auth pages. Buttons and other controls keep an
 * `Icon`. Decorative: the title next to it carries the meaning, so it has no
 * accessible name.
 *
 * One drawing serves both themes, unless it has a `dark` variant (the
 * microphone glows on dark surfaces). The switch uses `[.dark_&]:`, not
 * `dark:`, which follows the system setting instead of the app's theme.
 *
 * @example
 * <Illustration name="note" />
 */
export const Illustration = ({
  name,
  size = 120,
  className = '',
}: IllustrationProps) => {
  const source: { light: string; dark?: string } = SOURCES[name];
  const shared = { width: size, height: size, draggable: false };

  return (
    <>
      <img
        {...shared}
        alt=""
        src={source.light}
        className={`shrink-0 ${source.dark ? '[.dark_&]:hidden' : ''} ${name === 'cv' ? CV_EDGE : ''} ${className}`}
      />
      {source.dark && (
        <img
          {...shared}
          alt=""
          src={source.dark}
          // Not fetched while the light theme hides it.
          loading="lazy"
          className={`hidden shrink-0 [.dark_&]:block ${className}`}
        />
      )}
    </>
  );
};
