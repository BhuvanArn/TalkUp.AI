import { changeLanguage } from '@/i18n';
import { act, fireEvent, render, screen } from '@testing-library/react';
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
    expect(screen.getByLabelText('Interview date (optional)')).toHaveAttribute(
      'type',
      'date',
    );
    expect(
      screen.getByText('Leave it empty if you don’t know yet.'),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Clear date' }),
    ).not.toBeInTheDocument();
  });

  it('turns the picked day into a local Date', () => {
    const onChange = vi.fn();
    render(<InterviewDateField value={null} onChange={onChange} />);
    fireEvent.change(screen.getByLabelText('Interview date (optional)'), {
      target: { value: '2027-01-12' },
    });
    expect(onChange).toHaveBeenCalledWith(new Date(2027, 0, 12));
  });

  it('waits for a four-digit year before reporting the day', () => {
    // Typing the year fires a change per digit; 0002 must not become 1902.
    const onChange = vi.fn();
    render(<InterviewDateField value={null} onChange={onChange} />);
    const input = screen.getByLabelText('Interview date (optional)');
    for (const value of ['0002-08-01', '0020-08-01', '0202-08-01']) {
      fireEvent.change(input, { target: { value } });
      expect(input).toHaveValue(value);
    }
    expect(onChange).not.toHaveBeenCalled();

    fireEvent.change(input, { target: { value: '2027-08-01' } });
    expect(onChange).toHaveBeenCalledOnce();
    expect(onChange).toHaveBeenCalledWith(new Date(2027, 7, 1));
    expect(input).toHaveAttribute('max', '9999-12-31');
  });

  it('sends null when the input is emptied or cleared', () => {
    const onChange = vi.fn();
    render(<InterviewDateField value={inDays(10)} onChange={onChange} />);
    fireEvent.change(screen.getByLabelText('Interview date (optional)'), {
      target: { value: '' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Clear date' }));
    expect(onChange).toHaveBeenNthCalledWith(1, null);
    expect(onChange).toHaveBeenNthCalledWith(2, null);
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
