import { changeLanguage } from '@/i18n';
import { dateInputToIso } from '@/utils/date-input';
import { act, fireEvent, render, screen } from '@testing-library/react';
import i18next from 'i18next';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { InterviewDatePill } from './index';

const mockMutate = vi.fn();

vi.mock('@/services/applications/hooks', () => ({
  useUpdateApplicationInterviewAt: () => ({ mutate: mockMutate }),
}));

describe('InterviewDatePill', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-07-12T10:00:00.000Z'));
  });

  afterEach(async () => {
    vi.useRealTimers();
    await act(() => i18next.changeLanguage('en'));
    localStorage.clear();
  });

  // Fri 24 Jul 2026, 18:00 local: later in the day than the stored noon.
  it.each([
    ['2026-07-24', 'Interview today'],
    ['2026-07-25', 'Interview tomorrow, Saturday 25 July'],
    ['2026-07-26', 'Interview on Sunday 26 July, in 2 days'],
    ['2026-08-01', 'Interview on Saturday 1 August, in 8 days'],
    ['2028-07-24', 'Interview on Monday 24 July 2028, in 731 days'],
    ['2026-07-23', 'Interview held on 23 July'],
    ['2025-12-23', 'Interview held on 23 December 2025'],
  ])('counts in calendar days: %s', (day, sentence) => {
    vi.setSystemTime(new Date(2026, 6, 24, 18));
    render(
      <InterviewDatePill
        applicationId="app-1"
        interviewAt={dateInputToIso(day)}
      />,
    );
    expect(
      screen.getByRole('button', {
        name: `Interview date ${sentence} Change`,
      }),
    ).toBeInTheDocument();
  });

  it('speaks French', async () => {
    await act(() => changeLanguage('fr'));
    render(
      <InterviewDatePill
        applicationId="app-1"
        interviewAt="2026-07-26T10:00:00.000Z"
      />,
    );
    const button = screen.getByRole('button', {
      name: /Entretien dimanche 26 juillet, dans 14 jours Modifier/,
    });
    fireEvent.click(button);
    expect(
      screen.getByRole('textbox', { name: 'Date d’entretien' }),
    ).toHaveValue('26/07/2026');
  });

  it('treats an unreadable date as none', () => {
    render(<InterviewDatePill applicationId="app-1" interviewAt="nope" />);
    fireEvent.click(
      screen.getByRole('button', { name: 'Add the interview date' }),
    );
    expect(screen.getByRole('textbox', { name: 'Interview date' })).toHaveValue(
      '',
    );
  });

  it('lets the user edit an already-set date', () => {
    render(
      <InterviewDatePill
        applicationId="app-1"
        interviewAt="2026-07-26T10:00:00.000Z"
      />,
    );
    // One button with a "Change" cue; it opens the panel on the saved date.
    // Named as the native input was: the field, then what it shows.
    const pill = screen.getByRole('button', {
      name: /^Interview date Interview on Sunday 26 July/,
    });
    fireEvent.click(pill);
    const input = screen.getByRole('textbox', { name: 'Interview date' });
    expect(input).toHaveValue('07/26/2026');
    expect(input).toHaveFocus();
    // A typed day writes through the same mutation.
    fireEvent.change(input, { target: { value: '08152026' } });
    expect(mockMutate).toHaveBeenCalledWith({
      applicationId: 'app-1',
      interviewAt: new Date(2026, 7, 15, 12).toISOString(),
    });
  });

  it('saves the day picked in the calendar from the unset state', () => {
    render(<InterviewDatePill applicationId="app-1" interviewAt={null} />);
    fireEvent.click(
      screen.getByRole('button', { name: /add the interview date/i }),
    );
    expect(
      screen.getByRole('dialog', { name: 'Interview date' }),
    ).toBeVisible();
    // The calendar opens on today's month (July 2026).
    fireEvent.click(
      screen.getByRole('button', { name: 'Sunday, July 26th, 2026' }),
    );
    expect(mockMutate).toHaveBeenCalledWith({
      applicationId: 'app-1',
      interviewAt: new Date(2026, 6, 26, 12).toISOString(),
    });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('keeps the panel open on Enter over a refused date', () => {
    render(<InterviewDatePill applicationId="app-1" interviewAt={null} />);
    fireEvent.click(
      screen.getByRole('button', { name: /add the interview date/i }),
    );
    const input = screen.getByRole('textbox', { name: 'Interview date' });
    fireEvent.change(input, { target: { value: '02312027' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent(
      'This date does not exist.',
    );
    expect(input).toHaveFocus();
    expect(mockMutate).not.toHaveBeenCalled();
  });

  it('closes the panel on Enter over a valid date and gives the focus back', () => {
    render(<InterviewDatePill applicationId="app-1" interviewAt={null} />);
    const trigger = screen.getByRole('button', {
      name: /add the interview date/i,
    });
    fireEvent.click(trigger);
    const input = screen.getByRole('textbox', { name: 'Interview date' });
    fireEvent.change(input, { target: { value: '08012027' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
    expect(mockMutate).toHaveBeenCalledOnce();
  });

  it('sends nothing while the year is typed digit by digit', () => {
    render(<InterviewDatePill applicationId="app-1" interviewAt={null} />);
    fireEvent.click(
      screen.getByRole('button', { name: /add the interview date/i }),
    );
    const input = screen.getByRole('textbox', { name: 'Interview date' });
    for (const value of ['08/01/2', '08/01/20', '08/01/202']) {
      fireEvent.change(input, { target: { value } });
    }
    expect(mockMutate).not.toHaveBeenCalled();
    fireEvent.change(input, { target: { value: '08/01/2027' } });
    expect(mockMutate).toHaveBeenCalledOnce();
  });
});
