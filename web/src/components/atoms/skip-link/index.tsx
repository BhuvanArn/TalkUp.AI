import { Button } from '@/components/atoms/button';
import type { MouseEvent } from 'react';
import { useTranslation } from 'react-i18next';

import { MAIN_ID } from './main-id';

interface SkipLinkProps {
  /** Out of reach with the menu it skips, while a panel covers both. */
  inert?: boolean;
}

/**
 * The first stop of the keyboard on a page with a menu: it jumps over the menu,
 * to the page's `<main>`. Off screen until it has the focus, then laid over the
 * top left corner, so nothing moves (issue 391).
 */
export const SkipLink = ({ inert }: SkipLinkProps) => {
  const { t } = useTranslation('common');

  // Not the browser's own jump: it would add `#main` to the address, and a
  // step to Back.
  const skip = (event: MouseEvent) => {
    event.preventDefault();
    const main = document.getElementById(MAIN_ID);
    if (!main) return;
    // Focusable for this jump only. Left on, a click anywhere on the page would
    // give `<main>` the focus.
    main.tabIndex = -1;
    main.addEventListener('blur', () => main.removeAttribute('tabindex'), {
      once: true,
    });
    main.focus();
  };

  return (
    <Button
      asChild
      variant="contained"
      color="accent"
      className="fixed top-4 left-4 z-50 -translate-y-20 transition-none focus:translate-y-0"
    >
      <a href={`#${MAIN_ID}`} inert={inert} onClick={skip}>
        {t('skipLink.label')}
      </a>
    </Button>
  );
};
