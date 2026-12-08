import { changeLanguage } from '@/i18n';
import useTaliStore from '@/stores/useTaliStore';
import { act, fireEvent, render, screen } from '@testing-library/react';
import i18next from 'i18next';
import { afterEach, describe, expect, it } from 'vitest';

import { AskTali } from './AskTali';

describe('AskTali', () => {
  afterEach(() => {
    act(() => useTaliStore.setState({ isOpen: false }));
  });

  it('shows Tali and its label, and toggles the panel', () => {
    render(<AskTali />);
    const ask = screen.getByRole('button', { name: 'Ask Tali' });
    expect(ask).toHaveTextContent('Ask Tali');
    expect(ask).toHaveAttribute('aria-expanded', 'false');

    fireEvent.click(ask);
    expect(useTaliStore.getState().isOpen).toBe(true);
    expect(ask).toHaveAttribute('aria-expanded', 'true');

    fireEvent.click(ask);
    expect(useTaliStore.getState().isOpen).toBe(false);
  });

  it('keeps its label as its name in the icon rail', () => {
    render(<AskTali isCollapsed />);
    const ask = screen.getByRole('button', { name: 'Ask Tali' });
    expect(ask).not.toHaveTextContent('Ask Tali');
    expect(ask.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
  });

  it('winks on hover, not once Tali is open', () => {
    render(<AskTali />);
    const ask = screen.getByRole('button', { name: 'Ask Tali' });
    fireEvent.mouseEnter(ask);
    expect(ask.querySelector('svg')).toHaveAttribute('data-state', 'clin');

    render(<AskTali isCollapsed />);
    act(() => useTaliStore.getState().open());
    const rail = screen.getAllByRole('button', { name: 'Ask Tali' })[1];
    fireEvent.mouseEnter(rail);
    expect(rail.querySelector('svg')).toHaveAttribute('data-state', 'repos');
  });

  it('speaks French', async () => {
    await act(() => changeLanguage('fr'));
    render(<AskTali />);
    expect(
      screen.getByRole('button', { name: 'Demander à Tali' }),
    ).toBeInTheDocument();
    await act(() => i18next.changeLanguage('en'));
    localStorage.clear();
  });
});
