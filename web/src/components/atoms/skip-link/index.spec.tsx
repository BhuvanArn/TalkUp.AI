import { changeLanguage } from '@/i18n';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';

import { SkipLink } from './index';
import { MAIN_ID } from './main-id';

const renderPage = () =>
  render(
    <>
      <SkipLink />
      <nav>
        <a href="/agenda">Agenda</a>
      </nav>
      <main id={MAIN_ID}>
        <button type="button">First on the page</button>
      </main>
    </>,
  );

describe('SkipLink', () => {
  afterEach(async () => {
    await act(() => changeLanguage('en'));
    localStorage.clear();
  });

  it('jumps over the menu, to the first element of the page', async () => {
    const user = userEvent.setup();
    renderPage();

    await user.tab();
    const link = screen.getByRole('link', { name: 'Skip to content' });
    expect(link).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(screen.getByRole('main')).toHaveFocus();
    await user.tab();
    expect(
      screen.getByRole('button', { name: 'First on the page' }),
    ).toHaveFocus();
  });

  it('leaves the address and the page as they were', async () => {
    const user = userEvent.setup();
    renderPage();
    const before = window.location.href;

    await user.tab();
    await user.keyboard('{Enter}');
    expect(window.location.href).toBe(before);
    await user.tab();
    // A click on the page would give it the focus otherwise.
    expect(screen.getByRole('main')).not.toHaveAttribute('tabindex');
  });

  it('goes back to the start of a page already scrolled', async () => {
    const user = userEvent.setup();
    renderPage();
    const main = screen.getByRole('main');
    main.scrollTop = 500;
    document.documentElement.scrollTop = 900;

    await user.tab();
    await user.keyboard('{Enter}');
    expect(main.scrollTop).toBe(0);
    expect(document.documentElement.scrollTop).toBe(0);
  });

  it('does nothing while the page has no main area yet', async () => {
    const user = userEvent.setup();
    render(<SkipLink />);
    await user.tab();
    await user.keyboard('{Enter}');
    expect(screen.getByRole('link')).toHaveFocus();
  });

  it('speaks French', async () => {
    await act(() => changeLanguage('fr'));
    renderPage();
    expect(
      screen.getByRole('link', { name: 'Aller au contenu' }),
    ).toBeInTheDocument();
  });
});
