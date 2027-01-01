import type { Application } from '@/services/applications/types';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { format } from 'date-fns';
import { describe, expect, it, vi } from 'vitest';

import { InterviewDateDialog } from './index';

const application: Application = {
  applicationId: 'a1',
  companyName: 'Qonto',
  jobTitle: 'Data engineer',
  customName: null,
  status: 'interview',
  offerUrl: null,
  offerDetails: null,
  cvDetails: null,
  appliedAt: '2026-11-01T00:00:00.000Z',
  interviewAt: null,
  updatedAt: '2026-12-01T00:00:00.000Z',
  matchScore: null,
  matchScoreStatus: 'failed',
};

const setup = () => {
  const onSave = vi.fn();
  const onSkip = vi.fn();
  const ui = (open: boolean) => (
    <>
      <button type="button" id="card">
        Card
      </button>
      {open && (
        <InterviewDateDialog
          application={application}
          onSave={onSave}
          onSkip={onSkip}
          returnFocus={() => document.getElementById('card')}
        />
      )}
    </>
  );
  const { rerender } = render(ui(true));
  return {
    user: userEvent.setup(),
    onSave,
    onSkip,
    close: () => rerender(ui(false)),
    field: screen.getByRole('textbox', { name: 'Interview date' }),
    save: screen.getByRole('button', { name: 'Save the date' }),
  };
};

describe('InterviewDateDialog', () => {
  it('names the application and starts in the date field', () => {
    const { field, save } = setup();
    expect(
      screen.getByRole('dialog', { name: 'When is the interview?' }),
    ).toHaveTextContent('Qonto');
    expect(field).toHaveFocus();
    expect(save).toBeDisabled();
  });

  it('saves the typed day at noon with the button', async () => {
    const { user, onSave, save } = setup();
    await user.keyboard('08012027');
    await user.click(save);
    expect(onSave).toHaveBeenCalledExactlyOnceWith(
      new Date(2027, 7, 1, 12).toISOString(),
    );
  });

  it('saves on Enter in the field, and nothing while the date is refused', async () => {
    const { user, onSave, save } = setup();
    await user.keyboard('13402027{Enter}');
    expect(save).toBeDisabled();
    expect(onSave).not.toHaveBeenCalled();
    await user.clear(screen.getByRole('textbox'));
    await user.keyboard('08012027{Enter}');
    expect(onSave).toHaveBeenCalledExactlyOnceWith(
      new Date(2027, 7, 1, 12).toISOString(),
    );
  });

  it('never saves a date that was erased, whole or in part', async () => {
    const { user, onSave, field, save } = setup();
    await user.keyboard('08012027');
    await user.clear(field);
    await user.keyboard('{Enter}');
    expect(onSave).not.toHaveBeenCalled();
    expect(save).toBeDisabled();

    // Half erased, it counts as no date, and what is typed stays to be finished.
    await user.keyboard('08012027{Backspace}{Backspace}');
    expect(save).toBeDisabled();
    await user.keyboard('{Enter}');
    await user.tab();
    expect(field).toHaveValue('08/01/20');
    expect(save).toBeDisabled();
    expect(onSave).not.toHaveBeenCalled();
    await user.type(field, '28');
    await user.click(save);
    expect(onSave).toHaveBeenCalledExactlyOnceWith(
      new Date(2028, 7, 1, 12).toISOString(),
    );
  });

  it('lets the calendar pick again the day a refused date replaced', async () => {
    const { user, field, save } = setup();
    // Today: the day the calendar opens on.
    const today = format(new Date(), 'MM/dd/yyyy');
    await user.paste(today);
    expect(save).toBeEnabled();
    await user.paste('02/31/2027');
    expect(save).toBeDisabled();
    await user.click(screen.getByRole('button', { name: /^Choose a date/ }));
    await user.keyboard('{Enter}');
    expect(field).toHaveValue(today);
    expect(save).toBeEnabled();
  });

  it('skips with its button and with Escape, but Escape first closes the calendar', async () => {
    const { user, onSave, onSkip } = setup();
    await user.click(
      screen.getByRole('button', { name: 'Choose a date in the calendar' }),
    );
    await user.keyboard('{Escape}');
    expect(onSkip).not.toHaveBeenCalled();
    await user.keyboard('{Escape}');
    await user.click(screen.getByRole('button', { name: 'I don’t know yet' }));
    expect(onSkip).toHaveBeenCalledTimes(2);
    expect(onSave).not.toHaveBeenCalled();
  });

  it('keeps the focus while open, and gives it to the card on close', () => {
    const { close, field } = setup();
    const card = screen.getByRole('button', { name: 'Card' });
    // What dnd-kit does one frame after a keyboard drag.
    card.focus();
    expect(field).toHaveFocus();
    close();
    expect(card).toHaveFocus();
  });
});
