import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';

import type { TaliGaze, TaliSize, TaliState } from './geometry';
import { tilePath } from './geometry';
import { TaliRig } from './rig';

export type { TaliGaze, TaliSize, TaliState } from './geometry';

/** Tali's name: a product name, so it stays out of the locale files. */
export const TALI_NAME = 'Tali';

interface TaliAvatarProps {
  /** 24 next to a message, 32 in the panel header, 56 on the welcome screen and the open button. */
  size: TaliSize;
  /** Repos (idle), Sourire (smile), Clin d'œil (wink), Parle (talking while Tali writes). */
  state?: TaliState;
  /** Where Tali looks: at the person, the message field, or the text being written. */
  gaze?: TaliGaze;
  /** Occasional blink or glance while idle. Keep it to one avatar per screen. */
  idle?: boolean;
  className?: string;
}

const prefersReducedMotion = () =>
  typeof window !== 'undefined' &&
  typeof window.matchMedia === 'function' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * TaliAvatar
 *
 * Tali's face (backlog G6, direction C "Regard" of
 * docs/design/pistes/tali-avatar-accueil): a superellipse tile in the accent
 * colour, a face in `on-accent`, so it follows light, dark and the
 * organization view. Decorative: the name next to it carries the meaning.
 *
 * The face is animated by a small rig that writes SVG attributes directly
 * (no React render per frame). With reduced motion, states change without
 * movement.
 *
 * @example
 * <TaliAvatar size={32} state={isTyping ? 'parle' : 'repos'} idle />
 */
export const TaliAvatar = ({
  size,
  state = 'repos',
  gaze = 'person',
  idle = false,
  className,
}: TaliAvatarProps) => {
  const face = useRef<SVGGElement>(null);
  const eyes = useRef<SVGGElement>(null);
  const mouthGroup = useRef<SVGGElement>(null);
  const cheeks = useRef<SVGGElement>(null);
  const eyeL = useRef<SVGPathElement>(null);
  const eyeR = useRef<SVGPathElement>(null);
  const mouth = useRef<SVGPathElement>(null);
  const cheekL = useRef<SVGCircleElement>(null);
  const cheekR = useRef<SVGCircleElement>(null);
  const rig = useRef<TaliRig | null>(null);
  // The current state seeds a new rig (first mount or size change); later
  // changes go through setState below.
  const stateRef = useRef(state);
  stateRef.current = state;
  const tile = useMemo(() => tilePath(size), [size]);

  useLayoutEffect(() => {
    const parts = {
      face: face.current,
      eyes: eyes.current,
      mouthGroup: mouthGroup.current,
      cheeks: cheeks.current,
      eyeL: eyeL.current,
      eyeR: eyeR.current,
      mouth: mouth.current,
      cheekL: cheekL.current,
      cheekR: cheekR.current,
    };
    if (Object.values(parts).some((p) => !p)) return;
    const r = new TaliRig(
      parts as { [K in keyof typeof parts]: NonNullable<(typeof parts)[K]> },
      size,
      prefersReducedMotion,
      stateRef.current,
    );
    rig.current = r;
    return () => {
      r.destroy();
      rig.current = null;
    };
  }, [size]);

  useEffect(() => {
    rig.current?.setState(state);
  }, [state, size]);

  useEffect(() => {
    rig.current?.setGaze(gaze);
  }, [gaze, size]);

  useEffect(() => {
    rig.current?.setIdle(idle);
    return () => rig.current?.setIdle(false);
  }, [idle, size]);

  const ink =
    'fill-on-accent stroke-on-accent [stroke-linejoin:round] [stroke-width:0] dark:[stroke-width:0.2]';

  return (
    <svg
      width={size}
      height={size}
      viewBox={`0 0 ${size} ${size}`}
      aria-hidden="true"
      focusable="false"
      data-state={state}
      className={`shrink-0 ${className ?? ''}`}
    >
      <path className="fill-accent" d={tile} />
      <g ref={face}>
        <g ref={cheeks}>
          <circle ref={cheekL} className="fill-on-accent" />
          <circle ref={cheekR} className="fill-on-accent" />
        </g>
        <g ref={mouthGroup}>
          <path ref={mouth} className={ink} />
        </g>
        <g ref={eyes}>
          <path ref={eyeL} className={ink} />
          <path ref={eyeR} className={ink} />
        </g>
      </g>
    </svg>
  );
};
