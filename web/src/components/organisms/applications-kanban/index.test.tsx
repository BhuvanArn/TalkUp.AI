import type { Application } from '@/services/applications/types';
import { act, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ApplicationsKanban } from './index';

const noop = () => undefined;

const make = (id: string, status: Application['status']): Application => ({
  applicationId: id,
  companyName: `Co ${id}`,
  jobTitle: 'Role',
  customName: null,
  status,
  offerUrl: null,
  offerDetails: null,
  cvDetails: null,
  appliedAt: '2026-07-01T00:00:00.000Z',
  interviewAt: null,
  updatedAt: '2026-07-08T00:00:00.000Z',
  matchScore: null,
  matchScoreStatus: 'failed',
});

describe('ApplicationsKanban', () => {
  it('groups applications into their status columns with counters', () => {
    render(
      <ApplicationsKanban
        applications={[
          make('a1', 'sent'),
          make('a2', 'interview'),
          make('a3', 'interview'),
        ]}
        pendingIds={new Set()}
        onStatusChange={noop}
        onDelete={noop}
        onInterviewAtChange={noop}
        onOpenTraining={noop}
      />,
    );
    expect(screen.getByText('Sent')).toBeInTheDocument();
    const interviewColumn = screen.getByTestId('kanban-column-interview');
    expect(interviewColumn).toHaveTextContent('Co a2');
    expect(interviewColumn).toHaveTextContent('Co a3');
    expect(interviewColumn).toHaveTextContent('2');
  });

  it('shows an empty hint in columns without applications', () => {
    render(
      <ApplicationsKanban
        applications={[make('a1', 'sent')]}
        pendingIds={new Set()}
        onStatusChange={noop}
        onDelete={noop}
        onInterviewAtChange={noop}
        onOpenTraining={noop}
      />,
    );
    expect(screen.getByTestId('kanban-column-accepted')).toHaveTextContent(
      'Drop a card here',
    );
  });

  it('says "None here" in empty columns while filtering, and marks the search', () => {
    render(
      <ApplicationsKanban
        applications={[make('a1', 'sent')]}
        pendingIds={new Set()}
        onStatusChange={noop}
        onDelete={noop}
        onInterviewAtChange={noop}
        onOpenTraining={noop}
        isFiltered
        query="a1"
      />,
    );
    expect(screen.getByTestId('kanban-column-accepted')).toHaveTextContent(
      'None here',
    );
    expect(screen.getByText('a1').tagName).toBe('MARK');
  });

  it('folds the Rejected column to a summary and moves focus as it toggles', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    const Board = () => {
      const [collapsed, setCollapsed] = useState(true);
      return (
        <ApplicationsKanban
          applications={[make('a1', 'rejected'), make('a2', 'rejected')]}
          pendingIds={new Set()}
          onStatusChange={noop}
          onDelete={noop}
          onInterviewAtChange={noop}
          onOpenTraining={noop}
          rejectedCollapsed={collapsed}
          onRejectedCollapsedChange={(next) => {
            setCollapsed(next);
            onChange(next);
          }}
        />
      );
    };
    render(<Board />);
    const column = screen.getByTestId('kanban-column-rejected');
    expect(column).toHaveTextContent(
      '2 hidden: rejections stay out of the way.',
    );
    expect(column).not.toHaveTextContent('Co a1');

    await user.click(screen.getByRole('button', { name: 'Show' }));
    expect(onChange).toHaveBeenLastCalledWith(false);
    expect(column).toHaveTextContent('Co a1');
    expect(screen.getByRole('button', { name: 'Hide' })).toHaveFocus();

    await user.click(screen.getByRole('button', { name: 'Hide' }));
    expect(onChange).toHaveBeenLastCalledWith(true);
    expect(screen.getByRole('button', { name: 'Show' })).toHaveFocus();
  });

  it('never folds an empty Rejected column', () => {
    render(
      <ApplicationsKanban
        applications={[make('a1', 'sent')]}
        pendingIds={new Set()}
        onStatusChange={noop}
        onDelete={noop}
        onInterviewAtChange={noop}
        onOpenTraining={noop}
        rejectedCollapsed
        onRejectedCollapsedChange={noop}
      />,
    );
    expect(screen.queryByRole('button', { name: 'Show' })).toBeNull();
    expect(screen.getByTestId('kanban-column-rejected')).toHaveTextContent(
      'Rejections archive here',
    );
  });
});

describe('ApplicationsKanban on a phone (backlog M1)', () => {
  const phone = () =>
    vi.spyOn(window, 'matchMedia').mockImplementation(
      (query: string) =>
        ({
          matches: query.includes('48rem'),
          media: query,
          addEventListener: () => {},
          removeEventListener: () => {},
        }) as unknown as MediaQueryList,
    );
  afterEach(() => vi.mocked(window.matchMedia).mockRestore?.());

  const renderPhone = (applications: Application[], isFiltered = false) =>
    render(
      <ApplicationsKanban
        applications={applications}
        isFiltered={isFiltered}
        pendingIds={new Set()}
        onStatusChange={noop}
        onDelete={noop}
        onInterviewAtChange={noop}
        onOpenTraining={noop}
      />,
    );

  it('shows the track of three steps over one list, interviews first', () => {
    phone();
    renderPhone([
      make('a1', 'sent'),
      make('a2', 'interview'),
      make('a3', 'interview'),
    ]);
    expect(screen.queryByTestId('kanban-column-sent')).not.toBeInTheDocument();
    expect(
      screen.getByRole('tablist', { name: 'Application track' }),
    ).toBeInTheDocument();
    const tabs = screen.getAllByRole('tab');
    expect(tabs).toHaveLength(3);
    const interview = screen.getByRole('tab', { name: /Interview/ });
    expect(interview).toHaveAttribute('aria-selected', 'true');
    expect(interview).toHaveAccessibleName('Interview 2 applications');
    const panel = screen.getByRole('tabpanel');
    expect(panel).toHaveTextContent('Co a2');
    expect(panel).not.toHaveTextContent('Co a1');
  });

  it('marks where each card is on the track', () => {
    phone();
    renderPhone([make('a1', 'interview')]);
    expect(
      screen.getByRole('img', { name: 'Step 2 of 3: Interview' }),
    ).toBeInTheDocument();
  });

  it('switches steps on click and with the arrow keys', () => {
    phone();
    renderPhone([make('a1', 'sent'), make('a2', 'interview')]);
    fireEvent.click(screen.getByRole('tab', { name: /Sent/ }));
    expect(screen.getByRole('tabpanel')).toHaveTextContent('Co a1');

    const sent = screen.getByRole('tab', { name: /Sent/ });
    fireEvent.keyDown(sent, { key: 'ArrowLeft' });
    const answer = screen.getByRole('tab', { name: /Answer/ });
    expect(answer).toHaveAttribute('aria-selected', 'true');
    expect(answer).toHaveFocus();
    expect(screen.getByRole('tabpanel')).toHaveTextContent('No answer yet.');
  });

  it('lists the offers, then the refusals, under the answer step', () => {
    phone();
    renderPhone([
      make('r1', 'rejected'),
      make('w1', 'accepted'),
      make('r2', 'rejected'),
    ]);
    const answer = screen.getByRole('tab', { name: /Answer/ });
    expect(answer).toHaveAttribute('aria-selected', 'true');
    expect(answer).toHaveTextContent('1 accepted2 rejected');
    const groups = screen.getAllByRole('region');
    expect(groups.map((group) => group.getAttribute('aria-label'))).toEqual([
      'Accepted',
      'Rejected',
    ]);
    expect(groups[1]).toHaveTextContent('Co r1');
    expect(groups[1]).toHaveTextContent('Co r2');
  });

  it('opens a search on the first step it fills', () => {
    phone();
    renderPhone([make('a1', 'accepted')], true);
    expect(screen.getByRole('tab', { name: /Answer/ })).toHaveAttribute(
      'aria-selected',
      'true',
    );
  });

  // Focus and selection move together, empty steps included.
  it('lets a search select an empty step, and reopens on a filled one when it changes', () => {
    phone();
    const { rerender } = renderPhone([make('a1', 'sent')], true);
    fireEvent.keyDown(screen.getByRole('tab', { name: /Sent/ }), {
      key: 'ArrowRight',
    });
    const interview = screen.getByRole('tab', { name: /Interview/ });
    expect(interview).toHaveAttribute('aria-selected', 'true');
    expect(interview).toHaveFocus();
    expect(screen.getByRole('tabpanel')).toHaveTextContent('None here');

    rerender(
      <ApplicationsKanban
        applications={[make('a2', 'accepted')]}
        isFiltered
        pendingIds={new Set()}
        onStatusChange={noop}
        onDelete={noop}
        onInterviewAtChange={noop}
        onOpenTraining={noop}
      />,
    );
    expect(screen.getByRole('tab', { name: /Answer/ })).toHaveAttribute(
      'aria-selected',
      'true',
    );
  });

  // A phone turned sideways: the board's touch sensor must still be set up.
  it('sets up touch drag when the window widens past 768 px', () => {
    let isPhone = true;
    const listeners = new Set<() => void>();
    vi.spyOn(window, 'matchMedia').mockImplementation(
      (query: string) =>
        ({
          get matches() {
            return isPhone && query.includes('48rem');
          },
          media: query,
          addEventListener: (_: string, cb: () => void) => listeners.add(cb),
          removeEventListener: (_: string, cb: () => void) =>
            listeners.delete(cb),
        }) as unknown as MediaQueryList,
    );
    const addListener = vi.spyOn(window, 'addEventListener');
    const touchSetups = () =>
      addListener.mock.calls.filter(([type]) => type === 'touchmove');
    renderPhone([make('a1', 'sent')]);
    expect(touchSetups()).toHaveLength(0);

    act(() => {
      isPhone = false;
      listeners.forEach((cb) => cb());
    });
    expect(screen.getByTestId('kanban-column-sent')).toBeInTheDocument();
    expect(touchSetups()).not.toHaveLength(0);
    addListener.mockRestore();
  });

  it('offers no drag on a phone, where there is no column to drop in', () => {
    // Wide, the card's handle announces its drag...
    const wide = renderPhone([make('a1', 'sent')]);
    expect(
      wide.container.querySelector('[aria-roledescription="draggable card"]'),
    ).not.toBeNull();
    wide.unmount();

    // ...not on a phone.
    phone();
    const { container } = renderPhone([make('a1', 'sent')]);
    expect(
      container.querySelector('[aria-roledescription="draggable card"]'),
    ).toBeNull();
    expect(screen.getByTestId('application-card')).not.toHaveClass(
      'cursor-grab',
    );
  });
});

// #284: the whole card drags, past a threshold, while its own controls and the
// keyboard keep working. jsdom has no layout, so these check that a drag starts
// (dnd-kit sets aria-pressed on the card's handle), not where it lands; the e2e
// suite drops a card in another column.
describe('ApplicationsKanban card drag', () => {
  // After a drag, dnd-kit swallows clicks on the document for 50ms (so the
  // release never clicks what lies under the card); let it lapse between tests.
  afterEach(() => new Promise((resolve) => setTimeout(resolve, 60)));

  // The keyboard sensor listens for its next keys from the next tick.
  const tick = () => act(() => new Promise((resolve) => setTimeout(resolve)));

  const renderBoard = (onOpenTraining = vi.fn()) => {
    render(
      <ApplicationsKanban
        applications={[make('a1', 'sent')]}
        pendingIds={new Set()}
        onStatusChange={noop}
        onDelete={noop}
        onInterviewAtChange={noop}
        onOpenTraining={onOpenTraining}
      />,
    );
    return {
      card: screen.getByTestId('application-card'),
      handle: screen.getByRole('button', { name: 'Move Co a1' }),
      name: screen.getByRole('button', { name: /^Co a1/ }),
      onOpenTraining,
    };
  };

  const pressAndMove = (element: Element, dx: number) => {
    fireEvent.mouseDown(element, { button: 0, clientX: 0, clientY: 0 });
    fireEvent.mouseMove(document, { clientX: dx, clientY: 0 });
  };

  const release = () => fireEvent.mouseUp(document);

  it('starts a drag from the body of the card, past the 8px threshold', () => {
    const { handle } = renderBoard();
    const body = screen.getByText(/^Sent /);
    pressAndMove(body, 4);
    expect(handle).not.toHaveAttribute('aria-pressed', 'true');
    fireEvent.mouseMove(document, { clientX: 24, clientY: 0 });
    expect(handle).toHaveAttribute('aria-pressed', 'true');
    act(release);
    expect(handle).not.toHaveAttribute('aria-pressed', 'true');
  });

  it('drags from the name, and the release does not open the application', () => {
    const { handle, name, onOpenTraining } = renderBoard();
    pressAndMove(name, 40);
    expect(handle).toHaveAttribute('aria-pressed', 'true');
    act(release);
    fireEvent.click(name);
    expect(onOpenTraining).not.toHaveBeenCalled();
  });

  it('opens nothing when a cancelled drag is released later, but the next click does', async () => {
    const { handle, name, onOpenTraining } = renderBoard();
    pressAndMove(name, 40);
    fireEvent.keyDown(document, { code: 'Escape', key: 'Escape' });
    expect(handle).not.toHaveAttribute('aria-pressed', 'true');
    // Past the 50ms during which dnd-kit swallows clicks.
    await act(() => new Promise((resolve) => setTimeout(resolve, 60)));
    fireEvent.click(name, { detail: 1 });
    expect(onOpenTraining).not.toHaveBeenCalled();

    fireEvent.pointerDown(name);
    fireEvent.click(name, { detail: 1 });
    expect(onOpenTraining).toHaveBeenCalledOnce();
  });

  it('opens the application from its name on a click with a slight move', () => {
    const { handle, name, onOpenTraining } = renderBoard();
    pressAndMove(name, 4);
    expect(handle).not.toHaveAttribute('aria-pressed', 'true');
    act(release);
    fireEvent.click(name);
    expect(onOpenTraining).toHaveBeenCalledWith('a1');
  });

  it('frames the empty columns only while a card is in the air', () => {
    const { card } = renderBoard();
    const hint = screen.getByText("Drop a card here when it's a win 🎉");
    expect(hint).not.toHaveClass('border-dashed');
    pressAndMove(card, 40);
    expect(hint).toHaveClass('border-dashed');
    act(release);
    expect(hint).not.toHaveClass('border-dashed');
  });

  it('says the application, not its id, when it is picked up', () => {
    const { card } = renderBoard();
    pressAndMove(card, 40);
    expect(screen.getByRole('status')).toHaveTextContent('Co a1 picked up.');
    act(release);
  });

  it('keeps a click with a slight move a click, and the roadmap link opens', () => {
    const { card, handle, onOpenTraining } = renderBoard();
    pressAndMove(card, 4);
    // Checked while the button is still down, under the 8px threshold.
    expect(handle).not.toHaveAttribute('aria-pressed', 'true');
    act(release);

    fireEvent.click(screen.getByRole('button', { name: 'Open the roadmap' }));
    expect(onOpenTraining).toHaveBeenCalledWith('a1');
  });

  it('never drags from the menu, its items or its date field', () => {
    const { handle } = renderBoard();
    const trigger = screen.getByLabelText('Application actions');
    pressAndMove(trigger, 40);
    expect(handle).not.toHaveAttribute('aria-pressed', 'true');
    act(release);

    fireEvent.click(trigger);
    for (const control of [
      screen.getByLabelText('Interview date'),
      screen.getByRole('menuitem', { name: 'Interview' }),
      screen.getByRole('menu'),
    ]) {
      pressAndMove(control, 40);
      expect(handle).not.toHaveAttribute('aria-pressed', 'true');
      act(release);
    }
  });

  it('never drags from the date panel opened on the card', () => {
    render(
      <ApplicationsKanban
        applications={[make('a2', 'interview')]}
        pendingIds={new Set()}
        onStatusChange={noop}
        onDelete={noop}
        onInterviewAtChange={noop}
        onOpenTraining={noop}
      />,
    );
    fireEvent.click(
      screen.getByRole('button', { name: 'Add the interview date' }),
    );
    pressAndMove(screen.getByRole('dialog'), 40);
    expect(
      screen.getByRole('button', { name: 'Move Co a2' }),
    ).not.toHaveAttribute('aria-pressed', 'true');
    act(release);
  });

  it('never drags from the delete confirmation', () => {
    const { card, handle } = renderBoard();
    fireEvent.click(screen.getByLabelText('Application actions'));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Delete' }));
    // The modal sits inside the card: no grab cursor or hover under it.
    expect(card).not.toHaveClass('cursor-grab');
    expect(card).not.toHaveClass('hover:border-border-strong');
    pressAndMove(screen.getByRole('heading', { name: /delete/i }), 40);
    expect(handle).not.toHaveAttribute('aria-pressed', 'true');
    act(release);
  });

  it('never drags with the middle or back button', () => {
    const { handle } = renderBoard();
    const body = screen.getByText(/^Sent /);
    for (const button of [1, 3]) {
      fireEvent.mouseDown(body, { button, clientX: 0, clientY: 0 });
      fireEvent.mouseMove(document, { clientX: 40, clientY: 0 });
      expect(handle).not.toHaveAttribute('aria-pressed', 'true');
      act(release);
    }
  });

  it('never drags from the roadmap link', () => {
    const { handle } = renderBoard();
    pressAndMove(screen.getByRole('button', { name: 'Open the roadmap' }), 40);
    expect(handle).not.toHaveAttribute('aria-pressed', 'true');
    act(release);
  });

  it('picks the card up from the keyboard on its handle only', async () => {
    const { handle, name } = renderBoard();
    fireEvent.keyDown(name, { code: 'Space', key: ' ' });
    expect(handle).not.toHaveAttribute('aria-pressed', 'true');
    fireEvent.keyDown(
      screen.getByRole('button', { name: 'Open the roadmap' }),
      {
        code: 'Space',
        key: ' ',
      },
    );
    expect(handle).not.toHaveAttribute('aria-pressed', 'true');

    handle.focus();
    fireEvent.keyDown(handle, { code: 'Space', key: ' ' });
    expect(handle).toHaveAttribute('aria-pressed', 'true');
    await tick();
    fireEvent.keyDown(handle, { code: 'Escape', key: 'Escape' });
    expect(handle).not.toHaveAttribute('aria-pressed', 'true');
  });

  it('lets a finger scroll, and drags after a long press', () => {
    vi.useFakeTimers();
    try {
      const { handle } = renderBoard();
      const body = screen.getByText(/^Sent /);
      const touch = (y: number) => ({
        touches: [{ clientX: 0, clientY: y }],
      });

      // A swipe: the finger moves before the delay, the drag never starts.
      // Touch events stay on the element the finger first touched.
      fireEvent.touchStart(body, touch(0));
      fireEvent.touchMove(body, touch(30));
      act(() => vi.advanceTimersByTime(300));
      expect(handle).not.toHaveAttribute('aria-pressed', 'true');
      fireEvent.touchEnd(body);

      // A long press: still for 250ms, then the card is picked up.
      fireEvent.touchStart(body, touch(0));
      act(() => vi.advanceTimersByTime(300));
      expect(handle).toHaveAttribute('aria-pressed', 'true');
      act(() => {
        fireEvent.touchEnd(body);
      });
    } finally {
      vi.useRealTimers();
    }
  });
});
