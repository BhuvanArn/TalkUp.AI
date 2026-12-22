import { type KeyboardEvent, useRef } from 'react';

/**
 * Keyboard of the WAI-ARIA tabs pattern, with roving tabindex: Left/Right move
 * to the previous/next tab (wrapping around), Home/End to the first/last, and
 * each move selects the tab and focuses it. Shared by `Tabs` and
 * `ApplicationTrack`, so the two keep the same keys.
 *
 * Give each tab `ref={tabRef(index)}` and
 * `onKeyDown={(event) => onKeyDown(event, index)}`.
 */
export const useRovingTabs = <Key extends string>(
  keys: readonly Key[],
  onChange: (key: Key) => void,
) => {
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);

  const tabRef = (index: number) => (node: HTMLButtonElement | null) => {
    tabRefs.current[index] = node;
  };

  const onKeyDown = (event: KeyboardEvent, index: number) => {
    const target = {
      ArrowRight: index + 1,
      ArrowLeft: index - 1,
      Home: 0,
      End: keys.length - 1,
    }[event.key];
    if (target === undefined) return;
    event.preventDefault();
    const next = (target + keys.length) % keys.length;
    onChange(keys[next]);
    tabRefs.current[next]?.focus();
  };

  return { tabRef, onKeyDown };
};
