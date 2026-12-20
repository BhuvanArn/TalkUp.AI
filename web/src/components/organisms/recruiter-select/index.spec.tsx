import { changeLanguage } from '@/i18n';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { RecruiterSelectPage } from './index';

describe('RecruiterSelectPage', () => {
  afterEach(async () => {
    await changeLanguage('en');
  });

  it('keeps the start button disabled until a recruiter is chosen', async () => {
    const user = userEvent.setup();
    const onStart = vi.fn();
    render(<RecruiterSelectPage onStart={onStart} />);

    const start = screen.getByRole('button', { name: /use this recruiter/i });
    expect(start).toBeDisabled();
    expect(
      screen.getByRole('radio', { name: /Sophie Martin/i }),
    ).not.toBeChecked();
    expect(
      screen.getByRole('radio', { name: /Louis Moreau/i }),
    ).not.toBeChecked();
    expect(
      screen.getByRole('radio', { name: /Marc Bernard/i }),
    ).not.toBeChecked();

    await user.click(screen.getByRole('radio', { name: /Louis Moreau/i }));

    expect(start).toBeEnabled();
    expect(onStart).not.toHaveBeenCalled();

    await user.click(start);
    expect(onStart).toHaveBeenCalledWith('louis-moreau');
  });

  it('draws one of the three recruiters when the random card starts', async () => {
    const user = userEvent.setup();
    const onStart = vi.fn();
    const random = vi.spyOn(Math, 'random').mockReturnValue(0);
    render(<RecruiterSelectPage onStart={onStart} />);

    await user.click(screen.getByRole('radio', { name: /random recruiter/i }));
    await user.click(
      screen.getByRole('button', { name: /use this recruiter/i }),
    );

    expect(onStart).toHaveBeenCalledWith('sophie-martin');

    random.mockReturnValue(0.99);
    await user.click(
      screen.getByRole('button', { name: /use this recruiter/i }),
    );
    expect(onStart).toHaveBeenCalledWith('marc-bernard');
    random.mockRestore();
  });
  it.each([
    ['en' as const, /use this recruiter/i, 'Select a recruiter to continue.'],
    [
      'fr' as const,
      /choisir ce recruteur/i,
      'Sélectionnez un recruteur pour continuer.',
    ],
  ])(
    'shows why the start button is disabled, and links it (%s)',
    async (lang, buttonName, hint) => {
      await changeLanguage(lang);
      const user = userEvent.setup();
      render(<RecruiterSelectPage onStart={vi.fn()} />);

      const start = screen.getByRole('button', { name: buttonName });
      const message = screen.getByText(hint);
      expect(message).not.toHaveClass('sr-only');
      expect(start).toHaveAttribute('aria-describedby', message.id);
      expect(start).toHaveAccessibleDescription(hint);

      await user.click(screen.getByRole('radio', { name: /Sophie Martin/i }));
      expect(screen.queryByText(hint)).not.toBeInTheDocument();
      expect(start).not.toHaveAttribute('aria-describedby');
    },
  );
});
