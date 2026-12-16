import SimulationStepTrack from '@/components/molecules/simulation-step-track';
import SimulationTimeLeft from '@/components/molecules/simulation-time-left';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import SimulationExitDialog, { type SimulationExitDialogProps } from './index';

const props: SimulationExitDialogProps = {
  recruiterName: 'Sophie',
  secondsLeft: 250,
  answers: 3,
  isNavigating: false,
  isLeaving: false,
  onStay: vi.fn(),
  onLeave: vi.fn(),
};

describe('SimulationExitDialog', () => {
  it('says what is left and what the analysis will cover', () => {
    render(<SimulationExitDialog {...props} />);

    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveAccessibleDescription(
      /5 min left.*will cover your 3 answers/,
    );
    expect(
      screen.getByRole('button', { name: 'Leave and see the analysis' }),
    ).toBeInTheDocument();
  });

  it.each([
    [0, /will be empty/],
    [1, /the answer you have given/],
  ])('words %i answers', (answers, expected) => {
    render(<SimulationExitDialog {...props} answers={answers} />);
    expect(screen.getByRole('dialog')).toHaveAccessibleDescription(expected);
  });

  it('says the time is over instead of what is left', () => {
    render(<SimulationExitDialog {...props} secondsLeft={0} />);

    expect(screen.getByRole('dialog')).toHaveAccessibleDescription(
      /^Time is up, but Sophie hasn't wrapped up yet\./,
    );
  });

  it('does not promise the analysis when the user was going elsewhere', () => {
    render(<SimulationExitDialog {...props} isNavigating />);

    expect(
      screen.getByRole('button', { name: 'Leave the interview' }),
    ).toBeInTheDocument();
  });

  it('keeps focus inside, and Escape keeps going', () => {
    const onStay = vi.fn();
    render(<SimulationExitDialog {...props} onStay={onStay} />);
    const stay = screen.getByRole('button', { name: 'Keep going' });
    const leave = screen.getByRole('button', {
      name: 'Leave and see the analysis',
    });
    expect(stay).toHaveFocus();

    fireEvent.keyDown(stay, { key: 'Tab' });
    expect(leave).toHaveFocus();
    fireEvent.keyDown(leave, { key: 'Tab', shiftKey: true });
    expect(stay).toHaveFocus();

    fireEvent.keyDown(stay, { key: 'Escape' });
    expect(onStay).toHaveBeenCalledOnce();
  });
});

describe('SimulationExitDialog while leaving', () => {
  it('ignores Escape', () => {
    const onStay = vi.fn();
    render(<SimulationExitDialog {...props} onStay={onStay} isLeaving />);

    fireEvent.keyDown(document.body, { key: 'Escape' });

    expect(onStay).not.toHaveBeenCalled();
  });
});

describe('SimulationTimeLeft', () => {
  const timer = (secondsLeft: number) => {
    render(
      <SimulationTimeLeft secondsLeft={secondsLeft} recruiterName="Sophie" />,
    );
    return screen.getByRole('timer');
  };

  it('counts down, quietly until the last two minutes', () => {
    expect(timer(754)).toHaveTextContent('12:34 left');
    expect(screen.queryByText('2 minutes left')).not.toBeInTheDocument();
  });

  it('warns for the last two minutes', () => {
    expect(timer(120)).toHaveClass('bg-warning-weak');
    expect(screen.getByText('2 minutes left')).toBeInTheDocument();
  });

  it('says the recruiter is wrapping up once the time is over', () => {
    expect(timer(0)).toHaveTextContent("Time's up, Sophie is wrapping up");
  });
});

describe('SimulationStepTrack', () => {
  it('marks the current step and the done ones', () => {
    render(<SimulationStepTrack phase="skills" />);

    const steps = screen.getAllByRole('listitem');
    expect(steps).toHaveLength(6);
    expect(steps[2]).toHaveAttribute('aria-current', 'step');
    expect(steps[0]).toHaveTextContent('(done)');
    expect(steps[1]).toHaveTextContent('(done)');
    expect(steps[3]).not.toHaveTextContent('(done)');
  });
});
