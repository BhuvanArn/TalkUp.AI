import { changeLanguage } from '@/i18n';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import i18next from 'i18next';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { DateCalendar } from './index';

describe('DateCalendar', () => {
  afterEach(async () => {
    await act(() => i18next.changeLanguage('en'));
    localStorage.clear();
  });

  it('opens on the selected day, focused, and marks it selected', () => {
    render(<DateCalendar value="2027-01-12" onSelect={vi.fn()} focusOnMount />);
    expect(screen.getByRole('grid', { name: 'January 2027' })).toBeVisible();
    const day = screen.getByRole('button', {
      name: 'Tuesday, January 12th, 2027',
    });
    expect(day).toHaveFocus();
    expect(day.parentElement).toHaveAttribute('aria-selected', 'true');
    // One tab stop for the whole grid.
    expect(document.querySelectorAll('[data-day][tabindex="0"]')).toHaveLength(
      1,
    );
  });

  it('moves by day, week, month and year from the keyboard', async () => {
    const user = userEvent.setup();
    render(<DateCalendar value="2027-01-12" onSelect={vi.fn()} focusOnMount />);
    const focused = () => document.activeElement?.getAttribute('aria-label');

    await user.keyboard('{ArrowRight}');
    expect(focused()).toBe('Wednesday, January 13th, 2027');
    await user.keyboard('{ArrowDown}');
    expect(focused()).toBe('Wednesday, January 20th, 2027');
    await user.keyboard('{Home}');
    expect(focused()).toBe('Sunday, January 17th, 2027');
    await user.keyboard('{End}');
    expect(focused()).toBe('Saturday, January 23rd, 2027');
    await user.keyboard('{PageDown}');
    expect(focused()).toBe('Tuesday, February 23rd, 2027');
    expect(screen.getByRole('grid', { name: 'February 2027' })).toBeVisible();
    await user.keyboard('{Shift>}{PageUp}{/Shift}');
    expect(focused()).toBe('Monday, February 23rd, 2026');
  });

  it('reports the day picked with Enter or a click', async () => {
    const user = userEvent.setup();
    const onSelect = vi.fn();
    render(
      <DateCalendar value="2027-01-12" onSelect={onSelect} focusOnMount />,
    );
    await user.keyboard('{ArrowLeft}{Enter}');
    expect(onSelect).toHaveBeenLastCalledWith('2027-01-11');
    await user.click(screen.getByRole('button', { name: 'Next month' }));
    await user.click(
      screen.getByRole('button', { name: 'Monday, February 1st, 2027' }),
    );
    expect(onSelect).toHaveBeenLastCalledWith('2027-02-01');
  });

  it('starts the week on Monday in French', async () => {
    await act(() => changeLanguage('fr'));
    render(<DateCalendar value="2027-01-12" onSelect={vi.fn()} />);
    const headers = screen.getAllByRole('columnheader');
    expect(headers[0]).toHaveAccessibleName('lundi');
    expect(headers[6]).toHaveAccessibleName('dimanche');
    expect(screen.getByRole('grid', { name: 'janvier 2027' })).toBeVisible();
  });

  it('does not take the focus later after a key stopped at a bound', async () => {
    const user = userEvent.setup();
    const { rerender } = render(
      <>
        <DateCalendar value="2100-12-31" onSelect={vi.fn()} focusOnMount />
        <input aria-label="Typed" />
      </>,
    );
    await user.keyboard('{ArrowRight}');
    screen.getByRole('textbox', { name: 'Typed' }).focus();
    // A date typed in the field above moves the grid: the focus stays put.
    rerender(
      <>
        <DateCalendar value="2100-06-01" onSelect={vi.fn()} focusOnMount />
        <input aria-label="Typed" />
      </>,
    );
    expect(screen.getByRole('textbox', { name: 'Typed' })).toHaveFocus();
  });

  it('disables the month arrows at the bounds', () => {
    const { unmount } = render(
      <DateCalendar value="2100-12-31" onSelect={vi.fn()} />,
    );
    expect(screen.getByRole('button', { name: 'Next month' })).toBeDisabled();
    expect(
      screen.getByRole('button', { name: 'Previous month' }),
    ).toBeEnabled();
    unmount();
    render(<DateCalendar value="1900-01-01" onSelect={vi.fn()} />);
    expect(
      screen.getByRole('button', { name: 'Previous month' }),
    ).toBeDisabled();
  });

  it('does not go past the year bounds', async () => {
    const user = userEvent.setup();
    render(<DateCalendar value="2100-12-30" onSelect={vi.fn()} focusOnMount />);
    await user.keyboard('{Shift>}{PageDown}{/Shift}');
    expect(document.activeElement).toHaveAccessibleName(
      'Friday, December 31st, 2100',
    );
  });
});
