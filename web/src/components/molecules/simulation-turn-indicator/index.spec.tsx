import type { InterviewTurn } from '@/hooks/simulation/useInterviewTurn';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import SimulationTurnIndicator from './index';

const indicator = (
  turn: InterviewTurn | null,
  props: Partial<React.ComponentProps<typeof SimulationTurnIndicator>> = {},
) => (
  <SimulationTurnIndicator
    turn={turn}
    recruiterName="Sophie"
    isMicActive
    level={0}
    onUnmute={vi.fn()}
    {...props}
  />
);

describe('SimulationTurnIndicator (#320)', () => {
  it.each<[InterviewTurn, string]>([
    ['arriving', 'Sophie will be with you in a moment'],
    ['recruiter', 'Sophie is speaking, you’re next'],
    ['candidate', 'Your turn, we’re listening'],
    ['preparing', 'Sophie is preparing a reply. You can still add something.'],
    ['late', 'Sophie is taking longer than usual'],
    ['reconnecting', 'Reconnecting…'],
  ])('announces the turn %s', (turn, text) => {
    render(indicator(turn));

    expect(screen.getByRole('status')).toHaveTextContent(text);
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('says what to do when the reply does not come', () => {
    render(indicator('stuck'));

    expect(screen.getByRole('status')).toHaveTextContent(
      'Still no reply. Repeat your last sentence, or leave: your earlier answers are saved.',
    );
  });

  it('says the microphone is off on the candidate’s turn, and turns it on', () => {
    const onUnmute = vi.fn();
    render(indicator('candidate', { isMicActive: false, onUnmute }));

    expect(screen.getByRole('status')).toHaveTextContent(
      'Your microphone is off',
    );
    fireEvent.click(screen.getByRole('button', { name: 'Turn it on' }));
    expect(onUnmute).toHaveBeenCalledOnce();
  });

  it('keeps the microphone out of it while the recruiter speaks', () => {
    render(indicator('recruiter', { isMicActive: false }));

    expect(screen.getByRole('status')).toHaveTextContent(
      'Sophie is speaking, you’re next',
    );
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('says nothing before the call', () => {
    render(indicator(null));

    expect(screen.queryByText(/./)).not.toBeInTheDocument();
  });

  it('raises the bars with the voice, without announcing it', () => {
    const { container, rerender } = render(indicator('candidate'));
    const heights = () =>
      [...container.querySelectorAll<HTMLElement>('[style]')].map((bar) =>
        parseFloat(bar.style.height),
      );
    const quiet = heights();

    rerender(indicator('candidate', { level: 40 }));

    expect(quiet).toHaveLength(3);
    heights().forEach((height, bar) => {
      expect(height).toBeGreaterThan(quiet[bar]);
    });
    expect(screen.getByRole('status')).toHaveTextContent(
      'Your turn, we’re listening',
    );
  });
});
