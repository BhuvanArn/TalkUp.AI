import { changeLanguage } from '@/i18n';
import { act, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { IntegrationsSettings } from './IntegrationsSettings';

describe('IntegrationsSettings', () => {
  afterEach(async () => {
    await act(() => changeLanguage('en'));
  });

  // No integration is wired yet: LinkedIn says so instead of offering a
  // button that does nothing (backlog G1).
  it('lists LinkedIn as coming soon, with no action', () => {
    render(<IntegrationsSettings />);

    expect(
      screen.getByRole('heading', { name: 'LinkedIn' }),
    ).toBeInTheDocument();
    expect(screen.getByText('Coming soon')).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  // Google Calendar is connected from the Agenda page, not from here.
  it('does not list Google Calendar', () => {
    render(<IntegrationsSettings />);

    expect(screen.queryByText(/google/i)).not.toBeInTheDocument();
  });

  it('is translated in French', async () => {
    await act(() => changeLanguage('fr'));
    render(<IntegrationsSettings />);

    expect(
      screen.getByRole('heading', { name: 'Intégrations' }),
    ).toBeInTheDocument();
    expect(screen.getByText('Bientôt disponible')).toBeInTheDocument();
  });
});
