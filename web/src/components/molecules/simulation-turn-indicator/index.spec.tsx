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
    onReconnect={vi.fn()}
    {...props}
  />
);

describe('SimulationTurnIndicator (#320)', () => {
  it.each<[InterviewTurn, string]>([
    ['arriving', 'Sophie will be with you in a moment'],
    ['arrivingLate', 'Sophie is taking longer than usual to join'],
    [
      'arrivingStuck',
      'Sophie is not joining. Leave, then start the interview again.',
    ],
    ['recruiter', 'Sophie is speaking, you’re next'],
    ['farewell', 'Sophie is wrapping up the interview'],
    ['candidate', 'Your turn, we’re listening'],
    ['repeat', 'We’re listening. Repeat your last answer.'],
    ['preparing', 'Sophie is preparing a reply'],
    ['late', 'Sophie is taking longer than usual. We’re still listening.'],
    ['reconnecting', 'Reconnecting…'],
    [
      'reconnectingLate',
      'Resuming takes a while. Wait, or leave: your answers are saved.',
    ],
  ])('announces the turn %s', (turn, text) => {
    render(indicator(turn));

    expect(screen.getByRole('status')).toHaveTextContent(text);
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('says what to do when the reply does not come', () => {
    render(indicator('stuck'));

    expect(screen.getByRole('status')).toHaveTextContent(
      'No reply. Repeat your last sentence, or leave: your answers are saved.',
    );
  });

  it('does not invite to speak with the microphone off', () => {
    render(indicator('late', { isMicActive: false }));

    expect(screen.getByRole('status')).toHaveTextContent(
      'Sophie is taking longer than usual. Your microphone is off.',
    );
  });

  it.each<[InterviewTurn, boolean, string]>([
    ['disconnected', true, 'Connection lost, your answers are saved'],
    ['disconnected', false, 'Connection lost, your answers are saved'],
    ['unreachable', true, 'Can’t connect for now'],
  ])(
    'offers to connect again (%s, microphone on: %s)',
    (turn, isMicActive, text) => {
      const onReconnect = vi.fn();
      render(indicator(turn, { isMicActive, onReconnect }));

      expect(screen.getByRole('status')).toHaveTextContent(text);
      fireEvent.click(screen.getByRole('button', { name: 'Reconnect' }));
      expect(onReconnect).toHaveBeenCalledOnce();
    },
  );

  it.each<[InterviewTurn, string]>([
    ['candidate', 'Your microphone is off'],
    ['stuck', 'Still no reply, and your microphone is off'],
  ])('offers to turn the microphone on (%s)', (turn, text) => {
    const onUnmute = vi.fn();
    render(indicator(turn, { isMicActive: false, onUnmute }));

    expect(screen.getByRole('status')).toHaveTextContent(text);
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

  it('says nothing before the call, from a region already in the page', () => {
    render(indicator(null));

    expect(screen.getByRole('status')).toBeVisible();
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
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

    expect(quiet).toHaveLength(5);
    heights().forEach((height, bar) => {
      expect(height).toBeGreaterThan(quiet[bar]);
    });
    expect(screen.getByRole('status')).toHaveTextContent(
      'Your turn, we’re listening',
    );
  });
});
