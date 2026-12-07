import { useState } from 'react';

import { SwitchButtonProps } from './types';

const SIZES = {
  sm: { group: 'h-6', item: 'h-6 py-0.5 text-button-s' },
  md: { group: 'h-10 p-0.5', item: 'h-full px-3.5 text-button-m' },
} as const;

/**
 * Switch Button component: two options, one pressed (`aria-pressed`).
 *
 * @param param0 Props for the SwitchButton component.
 * @returns the atomic component Switch Button
 */
export const SwitchButton = ({
  leftLabel,
  rightLabel,
  onSwitch,
  defaultActive = 'left',
  activeView,
  size = 'sm',
  label,
}: SwitchButtonProps) => {
  const [internalActive, setInternalActive] = useState<'left' | 'right'>(
    defaultActive,
  );

  const active = activeView ?? internalActive;
  const sizes = SIZES[size];

  const handleSwitch = (view: 'left' | 'right') => {
    if (activeView === undefined) {
      setInternalActive(view);
    }
    onSwitch(view);
  };

  const item = (view: 'left' | 'right', text: string) => (
    <button
      type="button"
      aria-pressed={active === view}
      onClick={() => handleSwitch(view)}
      className={`px-3 whitespace-nowrap cursor-pointer rounded-button transition-colors focus-ring focus-visible:ring-offset-1 focus-visible:ring-offset-surface ${sizes.item} ${
        active === view
          ? 'text-active bg-surface-raised hover:bg-surface-raised-hover'
          : 'text-idle'
      }`}
    >
      {text}
    </button>
  );

  return (
    <div
      role={label ? 'group' : undefined}
      aria-label={label}
      className={`flex shrink-0 items-center bg-surface border border-surface-raised rounded-button transition-colors ${sizes.group}`}
    >
      {item('left', leftLabel)}
      {item('right', rightLabel)}
    </div>
  );
};
