import { changeLanguage } from '@/i18n';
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

  it('uses the singular for one day left and one topic a week', () => {
    render(
      <InterviewDatePill
        applicationId="app-1"
        interviewAt="2026-07-13T10:00:00.000Z"
        topicsCount={1}
      />,
    );
    expect(screen.getByText(/1 day left/)).toBeInTheDocument();
    expect(screen.getByText(/≈1 topic\/week/)).toBeInTheDocument();
  });

  it('renders the date, countdown and pace in French', async () => {
    await act(() => changeLanguage('fr'));
    render(
      <InterviewDatePill
        applicationId="app-1"
        interviewAt="2026-07-26T10:00:00.000Z"
        topicsCount={4}
      />,
    );
    expect(screen.getByText('Entretien le 26 juil. 2026')).toBeInTheDocument();
    expect(screen.getByText(/14 jours restants/)).toBeInTheDocument();
    expect(screen.getByText(/2 sujets\/semaine/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Entretien le/ }));
    expect(
      screen.getByRole('textbox', { name: 'Date d’entretien' }),
    ).toHaveValue('26/07/2026');
  });

  it('shows date, countdown and pace when the interview date is set', () => {
    render(
      <InterviewDatePill
        applicationId="app-1"
        interviewAt="2026-07-26T10:00:00.000Z"
        topicsCount={4}
      />,
    );
    expect(screen.getByText(/26 Jul 2026/)).toBeInTheDocument();
    expect(screen.getByText(/14 days left/)).toBeInTheDocument();
    expect(screen.getByText(/2 topics\/week/)).toBeInTheDocument();
  });

  it('lets the user edit an already-set date', () => {
    render(
      <InterviewDatePill
        applicationId="app-1"
        interviewAt="2026-07-26T10:00:00.000Z"
        topicsCount={4}
      />,
    );
    // The set pill is one button with an Edit affordance; it opens the panel
    // on the saved date.
    expect(screen.getByText(/edit/i)).toBeInTheDocument();
    // Named as the native input was: the field, then what it shows.
    const pill = screen.getByRole('button', {
      name: /^Interview date Interview 26 Jul 2026/,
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
    render(
      <InterviewDatePill
        applicationId="app-1"
        interviewAt={null}
        topicsCount={4}
      />,
    );
    fireEvent.click(
      screen.getByRole('button', { name: /add interview date/i }),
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
    render(
      <InterviewDatePill
        applicationId="app-1"
        interviewAt={null}
        topicsCount={4}
      />,
    );
    fireEvent.click(
      screen.getByRole('button', { name: /add interview date/i }),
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
    render(
      <InterviewDatePill
        applicationId="app-1"
        interviewAt={null}
        topicsCount={4}
      />,
    );
    const trigger = screen.getByRole('button', {
      name: /add interview date/i,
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
    render(
      <InterviewDatePill
        applicationId="app-1"
        interviewAt={null}
        topicsCount={4}
      />,
    );
    fireEvent.click(
      screen.getByRole('button', { name: /add interview date/i }),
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
