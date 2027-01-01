import { changeLanguage } from '@/i18n';
import type { Application } from '@/services/applications/types';
import { formatDay, isoToDateInput } from '@/utils/date-input';
import { DndContext } from '@dnd-kit/core';
import { act, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import i18next from 'i18next';
import { ReactNode, useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ApplicationCard } from './index';

// useDraggable needs a DndContext ancestor. No sensors: the default ones start a
// drag on any press, which the board's thresholds avoid.
const wrap = (ui: ReactNode) =>
  render(<DndContext sensors={[]}>{ui}</DndContext>);

const app: Application = {
  applicationId: 'a1',
  companyName: 'Datadog Paris',
  jobTitle: 'SRE Junior',
  customName: null,
  status: 'sent',
  offerUrl: null,
  offerDetails: null,
  cvDetails: null,
  appliedAt: '2026-07-01T00:00:00.000Z',
  interviewAt: null,
  updatedAt: '2026-07-08T00:00:00.000Z',
  matchScore: null,
  matchScoreStatus: 'failed',
};

const noop = () => undefined;

describe('ApplicationCard', () => {
  it('renders company, job title and roadmap link', () => {
    wrap(
      <ApplicationCard
        application={app}
        isPending={false}
        onStatusChange={noop}
        onDelete={noop}
        onInterviewAtChange={noop}
        onOpenTraining={noop}
      />,
    );
    expect(screen.getByText('Datadog Paris')).toBeInTheDocument();
    expect(screen.getByText('SRE Junior')).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Open the roadmap' }),
    ).toBeInTheDocument();
  });

  it('keeps the company in sight once the application is renamed', () => {
    wrap(
      <ApplicationCard
        application={{ ...app, customName: 'SRE Paris' }}
        isPending={false}
        onStatusChange={noop}
        onDelete={noop}
        onInterviewAtChange={noop}
        onOpenTraining={noop}
      />,
    );
    expect(screen.getByText('SRE Paris')).toBeInTheDocument();
    expect(screen.getByText('Datadog Paris · SRE Junior')).toBeInTheDocument();
  });

  it('changes status through the menu', () => {
    const onStatusChange = vi.fn();
    wrap(
      <ApplicationCard
        application={app}
        isPending={false}
        onStatusChange={onStatusChange}
        onDelete={noop}
        onInterviewAtChange={noop}
        onOpenTraining={noop}
      />,
    );
    fireEvent.click(screen.getByLabelText('Application actions'));
    // Menu items are grouped under a "Move to" header; the item is the status.
    fireEvent.click(screen.getByRole('menuitem', { name: 'Interview' }));
    expect(onStatusChange).toHaveBeenCalledWith('a1', 'interview');
  });

  // Regression for the CI e2e flake (issue #189): the outside-dismiss handler
  // must not swallow a menuitem activation. user-event fires the real
  // pointerdown/mousedown -> mouseup -> click ordering against a live document
  // listener, unlike fireEvent.click above, so it reproduces the race where a
  // press inside the menu closed it before the click landed.
  it('activates a menu item through a full press/release gesture', async () => {
    const user = userEvent.setup();
    const onStatusChange = vi.fn();
    wrap(
      <ApplicationCard
        application={app}
        isPending={false}
        onStatusChange={onStatusChange}
        onDelete={noop}
        onInterviewAtChange={noop}
        onOpenTraining={noop}
      />,
    );
    await user.click(screen.getByLabelText('Application actions'));
    await user.click(screen.getByRole('menuitem', { name: 'Interview' }));
    expect(onStatusChange).toHaveBeenCalledWith('a1', 'interview');
  });

  it('gives the focus back to the menu button when the delete is cancelled', async () => {
    const user = userEvent.setup();
    wrap(
      <ApplicationCard
        application={app}
        isPending={false}
        onStatusChange={noop}
        onDelete={noop}
        onInterviewAtChange={noop}
        onOpenTraining={noop}
      />,
    );
    await user.click(screen.getByLabelText('Application actions'));
    await user.click(screen.getByRole('menuitem', { name: 'Delete' }));
    expect(screen.getByRole('button', { name: 'Cancel' })).toHaveFocus();
    await user.keyboard('{Escape}');
    expect(screen.getByLabelText('Application actions')).toHaveFocus();
  });

  it('closes the menu on an outside press but keeps it open for inside presses', async () => {
    const user = userEvent.setup();
    wrap(
      <ApplicationCard
        application={app}
        isPending={false}
        onStatusChange={noop}
        onDelete={noop}
        onInterviewAtChange={noop}
        onOpenTraining={noop}
      />,
    );
    await user.click(screen.getByLabelText('Application actions'));
    expect(screen.getByRole('menu')).toBeInTheDocument();

    // A press that starts inside the menu (e.g. on the interview date input)
    // must not dismiss it mid-gesture.
    await user.click(screen.getByLabelText('Interview date'));
    expect(screen.getByRole('menu')).toBeInTheDocument();

    // A genuine outside press dismisses.
    await user.click(document.body);
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });

  it('saves the interview date only once its year is complete, keeping what is typed', async () => {
    const onInterviewAtChange = vi.fn();
    const user = userEvent.setup();
    wrap(
      <ApplicationCard
        application={{ ...app, interviewAt: '2027-03-10T00:00:00.000Z' }}
        isPending={false}
        onStatusChange={noop}
        onDelete={noop}
        onInterviewAtChange={onInterviewAtChange}
        onOpenTraining={noop}
      />,
    );
    await user.click(screen.getByLabelText('Application actions'));
    const input = screen.getByLabelText('Interview date');

    // English order, one key at a time: 2, 20, 202 are never a year.
    await user.clear(input);
    await user.type(input, '0801202');
    expect(input).toHaveValue('08/01/202');
    expect(onInterviewAtChange).not.toHaveBeenCalled();

    await user.type(input, '7');
    expect(onInterviewAtChange).toHaveBeenCalledOnce();
    expect(onInterviewAtChange).toHaveBeenCalledWith(
      'a1',
      new Date(2027, 7, 1, 12).toISOString(),
    );
  });

  it('shows the saved date again when the menu reopens after a half-typed year', async () => {
    const user = userEvent.setup();
    const onInterviewAtChange = vi.fn();
    wrap(
      <ApplicationCard
        application={{ ...app, interviewAt: '2027-03-10T00:00:00.000Z' }}
        isPending={false}
        onStatusChange={noop}
        onDelete={noop}
        onInterviewAtChange={onInterviewAtChange}
        onOpenTraining={noop}
      />,
    );
    const menuButton = screen.getByLabelText('Application actions');
    await user.click(menuButton);
    const input = screen.getByLabelText('Interview date');
    await user.clear(input);
    await user.type(input, '03/10/2');
    await user.click(menuButton);
    await user.click(menuButton);

    expect(screen.getByLabelText('Interview date')).toHaveValue(
      formatDay(isoToDateInput('2027-03-10T00:00:00.000Z'), 'mdy'),
    );
    expect(onInterviewAtChange).not.toHaveBeenCalled();
  });

  it('picks the date in the calendar, and Escape closes the calendar but not the menu', async () => {
    const user = userEvent.setup();
    const onInterviewAtChange = vi.fn();
    wrap(
      <ApplicationCard
        application={{ ...app, interviewAt: '2027-03-10T00:00:00.000Z' }}
        isPending={false}
        onStatusChange={noop}
        onDelete={noop}
        onInterviewAtChange={onInterviewAtChange}
        onOpenTraining={noop}
      />,
    );
    await user.click(screen.getByLabelText('Application actions'));
    await user.click(
      screen.getByRole('button', { name: /^Choose a date, currently/ }),
    );
    expect(
      screen.getByRole('dialog', { name: 'Calendar' }),
    ).toBeInTheDocument();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByRole('menu')).toBeInTheDocument();

    await user.click(
      screen.getByRole('button', { name: /^Choose a date, currently/ }),
    );
    await user.click(
      screen.getByRole('button', { name: 'Thursday, March 18th, 2027' }),
    );
    expect(onInterviewAtChange).toHaveBeenCalledWith(
      'a1',
      new Date(2027, 2, 18, 12).toISOString(),
    );
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('opens the application from its name, by mouse and by keyboard', async () => {
    const user = userEvent.setup();
    const onOpenTraining = vi.fn();
    wrap(
      <ApplicationCard
        application={app}
        isPending={false}
        onStatusChange={noop}
        onDelete={noop}
        onInterviewAtChange={noop}
        onOpenTraining={onOpenTraining}
      />,
    );
    const name = screen.getByRole('button', {
      name: /^Datadog Paris\s*SRE Junior$/,
    });
    await user.click(name);
    expect(onOpenTraining).toHaveBeenLastCalledWith('a1');
    name.focus();
    await user.keyboard('{Enter}');
    expect(onOpenTraining).toHaveBeenCalledTimes(2);
  });

  it('asks for the missing date at the interview step, on the card', async () => {
    const user = userEvent.setup();
    const onInterviewAtChange = vi.fn();
    wrap(
      <ApplicationCard
        application={{ ...app, status: 'interview' }}
        isPending={false}
        onStatusChange={noop}
        onDelete={noop}
        onInterviewAtChange={onInterviewAtChange}
        onOpenTraining={noop}
      />,
    );
    expect(screen.queryByText('No interview scheduled')).toBeNull();
    const add = screen.getByRole('button', { name: 'Add the interview date' });
    await user.click(add);
    await user.type(
      screen.getByRole('textbox', { name: 'Interview date' }),
      '08012027{Enter}',
    );
    expect(onInterviewAtChange).toHaveBeenCalledExactlyOnceWith(
      'a1',
      new Date(2027, 7, 1, 12).toISOString(),
    );
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(add).toHaveFocus();
  });

  it('keeps the focus on the date button while the date is being saved', async () => {
    const user = userEvent.setup();
    const Card = () => {
      const [isPending, setIsPending] = useState(false);
      return (
        <ApplicationCard
          application={{ ...app, status: 'interview' }}
          isPending={isPending}
          onStatusChange={noop}
          onDelete={noop}
          onInterviewAtChange={() => setIsPending(true)}
          onOpenTraining={noop}
        />
      );
    };
    wrap(<Card />);
    const add = screen.getByRole('button', { name: 'Add the interview date' });
    await user.click(add);
    await user.keyboard('08012027{Enter}');
    expect(add).toHaveFocus();
    // Frozen all the same.
    await user.click(add);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('only states that nothing is planned before the interview step', () => {
    wrap(
      <ApplicationCard
        application={app}
        isPending={false}
        onStatusChange={noop}
        onDelete={noop}
        onInterviewAtChange={noop}
        onOpenTraining={noop}
      />,
    );
    expect(screen.getByText('No interview scheduled')).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Add the interview date' }),
    ).toBeNull();
  });

  it('changes a saved date from the card', async () => {
    const user = userEvent.setup();
    const onInterviewAtChange = vi.fn();
    wrap(
      <ApplicationCard
        application={{ ...app, interviewAt: '2027-03-10T12:00:00.000Z' }}
        isPending={false}
        onStatusChange={noop}
        onDelete={noop}
        onInterviewAtChange={onInterviewAtChange}
        onOpenTraining={noop}
      />,
    );
    await user.click(
      screen.getByRole('button', { name: 'Interview on 10 Mar 2027' }),
    );
    await user.click(
      screen.getByRole('button', { name: 'Thursday, March 18th, 2027' }),
    );
    expect(onInterviewAtChange).toHaveBeenCalledWith(
      'a1',
      new Date(2027, 2, 18, 12).toISOString(),
    );
  });

  it('requires a confirmation modal to delete', () => {
    const onDelete = vi.fn();
    wrap(
      <ApplicationCard
        application={app}
        isPending={false}
        onStatusChange={noop}
        onDelete={onDelete}
        onInterviewAtChange={noop}
        onOpenTraining={noop}
      />,
    );
    // The menu "Delete" item only opens the confirmation modal; it does not
    // delete on its own.
    fireEvent.click(screen.getByLabelText('Application actions'));
    fireEvent.click(screen.getByText('Delete'));
    expect(onDelete).not.toHaveBeenCalled();
    expect(screen.getByText('Delete this application?')).toBeInTheDocument();

    // Confirming in the modal fires the delete.
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    expect(onDelete).toHaveBeenCalledWith('a1');
  });

  it('disables the menu while a mutation is pending', () => {
    wrap(
      <ApplicationCard
        application={app}
        isPending={true}
        onStatusChange={noop}
        onDelete={noop}
        onInterviewAtChange={noop}
        onOpenTraining={noop}
      />,
    );
    expect(screen.getByLabelText('Application actions')).toBeDisabled();
  });
});

describe('ApplicationCard in French', () => {
  afterEach(async () => {
    await act(() => i18next.changeLanguage('en'));
    localStorage.clear();
  });

  it('formats the interview date and the sent time in French', async () => {
    await act(() => changeLanguage('fr'));
    wrap(
      <ApplicationCard
        application={{ ...app, interviewAt: '2026-07-26T10:00:00.000Z' }}
        isPending={false}
        onStatusChange={noop}
        onDelete={noop}
        onInterviewAtChange={noop}
        onOpenTraining={noop}
      />,
    );
    expect(screen.getByText('Entretien le 26 juil. 2026')).toBeInTheDocument();
    expect(screen.getByText(/^Envoyée il y a /)).toBeInTheDocument();
    expect(screen.getByText('Ouvrir le parcours')).toBeInTheDocument();
  });
});
