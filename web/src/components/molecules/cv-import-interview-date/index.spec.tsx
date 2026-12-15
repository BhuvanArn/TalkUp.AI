import { changeLanguage } from '@/i18n';
import { act, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { format } from 'date-fns';
import i18next from 'i18next';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { InterviewDateField } from './index';

const inDays = (days: number) => {
  const d = new Date();
  d.setHours(12, 0, 0, 0);
  d.setDate(d.getDate() + days);
  return d;
};

describe('InterviewDateField', () => {
  afterEach(async () => {
    await act(() => i18next.changeLanguage('en'));
    localStorage.clear();
  });

  it('labels the date as optional and explains it can stay empty', () => {
    render(<InterviewDateField value={null} onChange={vi.fn()} />);
    const input = screen.getByLabelText('Interview date (optional)');
    expect(input).toHaveAttribute('placeholder', 'MM/DD/YYYY');
    expect(input).toHaveAccessibleDescription(
      'Format: MM/DD/YYYY Leave it empty if you don’t know yet.',
    );
    expect(
      screen.queryByRole('button', { name: 'Clear date' }),
    ).not.toBeInTheDocument();
  });

  it('turns the typed day into a local Date', async () => {
    const onChange = vi.fn();
    render(<InterviewDateField value={null} onChange={onChange} />);
    await userEvent.type(
      screen.getByLabelText('Interview date (optional)'),
      '01122027',
    );
    expect(onChange).toHaveBeenCalledExactlyOnceWith(new Date(2027, 0, 12));
  });

  it('waits for a four-digit year before reporting the day', async () => {
    // Typing the year one digit at a time must not become 1902.
    const onChange = vi.fn();
    render(<InterviewDateField value={null} onChange={onChange} />);
    const input = screen.getByLabelText('Interview date (optional)');
    await userEvent.type(input, '0801202');
    expect(input).toHaveValue('08/01/202');
    expect(onChange).not.toHaveBeenCalled();

    await userEvent.type(input, '7');
    expect(onChange).toHaveBeenCalledExactlyOnceWith(new Date(2027, 7, 1));
  });

  it('explains a year out of bounds and saves nothing', async () => {
    const onChange = vi.fn();
    render(<InterviewDateField value={null} onChange={onChange} />);
    const input = screen.getByLabelText('Interview date (optional)');
    await userEvent.type(input, '08011027');
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Enter a year between 1900 and 2100.',
    );
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(onChange).not.toHaveBeenCalled();
  });

  it('hides the countdown of the saved date while a refused one is typed', async () => {
    render(<InterviewDateField value={inDays(10)} onChange={vi.fn()} />);
    expect(screen.getByText('10 days left')).toBeInTheDocument();
    const input = screen.getByLabelText('Interview date (optional)');
    await userEvent.clear(input);
    await userEvent.type(input, '02312027');
    expect(screen.queryByText('10 days left')).not.toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent(
      'This date does not exist.',
    );
  });

  it('shows the countdown again once the refused date is fixed', async () => {
    const onChange = vi.fn();
    const { rerender } = render(
      <InterviewDateField value={inDays(10)} onChange={onChange} />,
    );
    const input = screen.getByLabelText('Interview date (optional)');
    await userEvent.clear(input);
    await userEvent.type(input, '02312027');
    expect(screen.queryByText(/days left/)).not.toBeInTheDocument();
    await userEvent.clear(input);
    const fixed = inDays(3);
    await userEvent.type(input, format(fixed, 'MMddyyyy'));
    expect(onChange).toHaveBeenCalled();
    rerender(<InterviewDateField value={fixed} onChange={onChange} />);
    expect(screen.getByText('3 days left')).toBeInTheDocument();
  });

  it('sends null when the field is left empty or cleared', async () => {
    const onChange = vi.fn();
    render(<InterviewDateField value={inDays(10)} onChange={onChange} />);
    const input = screen.getByLabelText('Interview date (optional)');
    await userEvent.clear(input);
    expect(onChange).not.toHaveBeenCalled();
    fireEvent.blur(input);
    fireEvent.click(screen.getByRole('button', { name: 'Clear date' }));
    expect(onChange).toHaveBeenNthCalledWith(1, null);
    expect(onChange).toHaveBeenNthCalledWith(2, null);
  });

  it('shows the date in the French order in French', async () => {
    await act(() => changeLanguage('fr'));
    render(
      <InterviewDateField value={new Date(2027, 0, 12)} onChange={vi.fn()} />,
    );
    const input = screen.getByLabelText('Date de l’entretien (facultatif)');
    expect(input).toHaveValue('12/01/2027');
    expect(input).toHaveAttribute('placeholder', 'JJ/MM/AAAA');
  });

  it.each([
    [0, 'Today!'],
    [1, 'Tomorrow!'],
    [3, '3 days left'],
    [10, '10 days left'],
  ])('counts down %i days as %p', (days, label) => {
    render(<InterviewDateField value={inDays(days)} onChange={vi.fn()} />);
    expect(screen.getByText(label)).toBeInTheDocument();
  });

  it('flags a date in the past', () => {
    render(<InterviewDateField value={inDays(-2)} onChange={vi.fn()} />);
    expect(screen.getByText('Overdue')).toBeInTheDocument();
    expect(screen.getByText('This date is in the past.')).toBeInTheDocument();
  });

  it('renders the countdown in French', async () => {
    await act(() => changeLanguage('fr'));
    render(<InterviewDateField value={inDays(3)} onChange={vi.fn()} />);
    expect(screen.getByText('3 jours restants')).toBeInTheDocument();
    expect(
      screen.getByLabelText('Date de l’entretien (facultatif)'),
    ).toBeInTheDocument();
  });
});
