import { TaliAvatar } from '@/components/atoms/tali-avatar';
import useTaliStore, {
  TALI_PANEL_ID,
  TALI_TRIGGER_ID,
} from '@/stores/useTaliStore';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { NavigationProps } from './types';

// How long Tali's wink lasts when the pointer reaches the entry.
const WINK_MS = 560;

/**
 * "Ask Tali", at the top of the nav (backlog G1): opens and closes Tali's
 * panel. In the icon rail only Tali's face shows, and the label becomes the
 * accessible name. Tali winks on hover and on keyboard focus, not on click.
 */
export const AskTali = ({ isCollapsed = false }: NavigationProps) => {
  const { t } = useTranslation('app');
  const isOpen = useTaliStore((s) => s.isOpen);
  const toggle = useTaliStore((s) => s.toggle);
  const [winking, setWinking] = useState(false);
  const winkTimer = useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined,
  );

  useEffect(() => () => clearTimeout(winkTimer.current), []);

  const wink = () => {
    if (isOpen || winking) return;
    setWinking(true);
    winkTimer.current = setTimeout(() => setWinking(false), WINK_MS);
  };

  return (
    <button
      type="button"
      id={TALI_TRIGGER_ID}
      onClick={toggle}
      onMouseEnter={wink}
      onFocus={(e) => {
        // Keyboard focus only: a click also focuses the button.
        if (e.currentTarget.matches(':focus-visible')) wink();
      }}
      aria-expanded={isOpen}
      aria-controls={TALI_PANEL_ID}
      aria-label={isCollapsed ? t('chat.ask') : undefined}
      className={`focus-ring flex shrink-0 cursor-pointer items-center rounded-button border text-button-s text-text transition-colors ${
        isCollapsed ? 'size-8 justify-center' : 'h-10 w-full gap-2.5 px-2'
      } ${
        isOpen
          ? 'border-accent bg-accent-weaker'
          : 'border-border-strong bg-background hover:bg-surface-sidebar-hover'
      }`}
    >
      <TaliAvatar size={24} state={winking ? 'clin' : 'repos'} />
      {!isCollapsed && <span className="truncate">{t('chat.ask')}</span>}
    </button>
  );
};
