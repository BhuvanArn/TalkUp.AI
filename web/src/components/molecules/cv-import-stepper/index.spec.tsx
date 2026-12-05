import { changeLanguage } from '@/i18n';
import { act, fireEvent, render, screen } from '@testing-library/react';
import i18next from 'i18next';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { type AnalysisStep, Stepper } from './index';

const renderStepper = (
  current: AnalysisStep,
  done: AnalysisStep[] = [],
  onSelect = vi.fn(),
) => {
  // In the page, done steps are always visited steps.
  render(
    <Stepper
      current={current}
      done={new Set(done)}
      reachable={new Set(done)}
      onSelect={onSelect}
    />,
  );
  return onSelect;
};

describe('Stepper', () => {
  afterEach(async () => {
    await act(() => i18next.changeLanguage('en'));
    localStorage.clear();
  });

  it('names the three inputs in order inside a labelled nav', () => {
    renderStepper('offer');
    const nav = screen.getByRole('navigation', { name: 'Analysis steps' });
    expect(nav).toHaveTextContent(
      /Job offer.*Your CV.*Interview date \(optional\)/,
    );
  });

  it('marks only the current step with aria-current', () => {
    renderStepper('cv', ['offer']);
    const current = screen
      .getAllByRole('listitem')
      .filter((li) => li.getAttribute('aria-current') === 'step');
    expect(current).toHaveLength(1);
    expect(current[0]).toHaveTextContent('Your CV');
  });

  it('turns done steps into buttons that reopen them', () => {
    const onSelect = renderStepper('date', ['offer', 'cv']);
    fireEvent.click(screen.getByRole('button', { name: /Job offer/ }));
    expect(onSelect).toHaveBeenCalledWith('offer');
    // The step on screen and the ones not done yet are not buttons.
    expect(screen.getAllByRole('button')).toHaveLength(2);
  });

  it('tells assistive tech a step is completed', () => {
    renderStepper('cv', ['offer']);
    expect(
      screen.getByRole('button', { name: 'Job offer (completed)' }),
    ).toBeInTheDocument();
  });

  it('keeps a step with an error reachable without calling it completed', () => {
    const onSelect = vi.fn();
    render(
      <Stepper
        current="date"
        done={new Set(['cv'])}
        attention={new Set(['offer'])}
        reachable={new Set(['offer', 'cv', 'date'])}
        onSelect={onSelect}
      />,
    );
    const offer = screen.getByRole('button', {
      name: 'Job offer (needs attention)',
    });
    fireEvent.click(offer);
    expect(onSelect).toHaveBeenCalledWith('offer');
    expect(
      screen.getByRole('button', { name: 'Your CV (completed)' }),
    ).toBeInTheDocument();
  });

  it('lets the user reopen a visited step that is not done', () => {
    const onSelect = vi.fn();
    render(
      <Stepper
        current="offer"
        done={new Set()}
        reachable={new Set(['offer', 'cv'])}
        onSelect={onSelect}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Your CV' }));
    expect(onSelect).toHaveBeenCalledWith('cv');
    // Never visited: still plain text.
    expect(screen.getAllByRole('button')).toHaveLength(1);
  });

  it('keeps a step that is not done as plain text', () => {
    renderStepper('offer', []);
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('renders in French', async () => {
    await act(() => changeLanguage('fr'));
    renderStepper('offer');
    expect(
      screen.getByRole('navigation', { name: 'Étapes de l’analyse' }),
    ).toHaveTextContent(/Offre d’emploi.*Votre CV.*Date de l’entretien/);
  });
});
