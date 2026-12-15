import { changeLanguage } from '@/i18n';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import i18next from 'i18next';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { DateField } from './index';

const Harness = ({
  initial = '',
  onChange = vi.fn(),
}: {
  initial?: string;
  onChange?: (day: string) => void;
}) => {
  const [value, setValue] = useState(initial);
  return (
    <>
      <label htmlFor="when">Interview date</label>
      <DateField
        id="when"
        value={value}
        onChange={(day) => {
          onChange(day);
          setValue(day);
        }}
      />
      <button type="button">Elsewhere</button>
    </>
  );
};

const field = () => screen.getByRole('textbox', { name: 'Interview date' });
const calendarButton = () =>
  screen.getByRole('button', { name: /^Choose a date/ });

describe('DateField', () => {
  afterEach(async () => {
    await act(() => i18next.changeLanguage('en'));
    localStorage.clear();
  });

  it('shows the saved day in the language order, with the format as hint', () => {
    render(<Harness initial="2027-01-12" />);
    expect(field()).toHaveValue('01/12/2027');
    expect(field()).toHaveAccessibleDescription('Format: MM/DD/YYYY');
  });

  it('names the calendar button with the date it holds', () => {
    const { unmount } = render(<Harness />);
    expect(calendarButton()).toHaveAccessibleName(
      'Choose a date in the calendar',
    );
    unmount();
    render(<Harness initial="2027-01-12" />);
    expect(calendarButton()).toHaveAccessibleName(
      'Choose a date, currently Tuesday, January 12th, 2027',
    );
  });

  it('builds the format hint from the order it reads, in each language', async () => {
    const { unmount } = render(<Harness initial="2027-01-12" />);
    expect(field()).toHaveAttribute('placeholder', 'MM/DD/YYYY');
    unmount();
    await act(() => changeLanguage('fr'));
    render(<Harness initial="2027-01-12" />);
    const input = screen.getByRole('textbox', { name: 'Interview date' });
    expect(input).toHaveAttribute('placeholder', 'JJ/MM/AAAA');
    // The day (12) sits where the hint puts JJ.
    expect(input).toHaveValue('12/01/2027');
  });

  it('opens the calendar on the day, picks one, and gives the focus back', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Harness initial="2027-01-12" onChange={onChange} />);

    await user.click(calendarButton());
    expect(calendarButton()).toHaveAttribute('aria-expanded', 'true');
    expect(
      screen.getByRole('button', { name: 'Tuesday, January 12th, 2027' }),
    ).toHaveFocus();
    await user.keyboard('{ArrowRight}{Enter}');

    expect(onChange).toHaveBeenCalledExactlyOnceWith('2027-01-13');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(field()).toHaveValue('01/13/2027');
    expect(field()).toHaveFocus();
  });

  it('opens with Alt+ArrowDown and closes with Escape, changing nothing', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Harness initial="2027-01-12" onChange={onChange} />);

    await user.click(field());
    await user.keyboard('{Alt>}{ArrowDown}{/Alt}');
    expect(screen.getByRole('dialog', { name: 'Calendar' })).toBeVisible();
    await user.keyboard('{ArrowDown}{Escape}');

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(field()).toHaveFocus();
    expect(onChange).not.toHaveBeenCalled();
  });

  it('closes on an outside press', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(calendarButton());
    await user.click(screen.getByRole('button', { name: 'Elsewhere' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('explains a day that does not exist, then clears the error once fixed', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);

    await user.type(field(), '02312027');
    expect(screen.getByRole('alert')).toHaveTextContent(
      'This date does not exist. Check the day and the month.',
    );
    // Left as is: the date stays, with its error, and nothing is saved.
    await user.tab();
    expect(field()).toHaveValue('02/31/2027');
    expect(onChange).not.toHaveBeenCalled();

    await user.clear(field());
    await user.type(field(), '02282027');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(onChange).toHaveBeenLastCalledWith('2027-02-28');
  });
});
