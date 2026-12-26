import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import SimulationTranscriptionArea from './index';

describe('SimulationTranscriptionArea', () => {
  it('shows an empty-state hint when there are no transcriptions', () => {
    render(<SimulationTranscriptionArea transcriptions={[]} />);

    expect(
      screen.getByText(/transcriptions will appear here/i),
    ).toBeInTheDocument();
  });

  it('renders the turns and hides the empty-state hint when transcriptions exist', () => {
    render(
      <SimulationTranscriptionArea
        transcriptions={[
          { isIA: false, text: 'Hello there' },
          { isIA: true, text: 'Hi, welcome' },
        ]}
      />,
    );

    expect(screen.getByText('You')).toBeInTheDocument();
    expect(screen.getByText('AI')).toBeInTheDocument();
    expect(screen.getByText('Hello there')).toBeInTheDocument();
    expect(screen.getByText('Hi, welcome')).toBeInTheDocument();
    expect(
      screen.queryByText(/transcriptions will appear here/i),
    ).not.toBeInTheDocument();
  });

  it('keeps the place of the reply while the recruiter prepares it', () => {
    const turns = [{ isIA: false, text: 'Hello there' }];
    const { rerender } = render(
      <SimulationTranscriptionArea
        transcriptions={turns}
        recruiterName="Sophie Martin"
        isRecruiterThinking
      />,
    );

    expect(screen.getByText('Sophie Martin')).toBeInTheDocument();
    expect(screen.getByText('Preparing a reply…')).toBeInTheDocument();

    rerender(
      <SimulationTranscriptionArea
        transcriptions={[...turns, { isIA: true, text: 'Hi, welcome' }]}
        recruiterName="Sophie Martin"
      />,
    );

    expect(screen.queryByText('Preparing a reply…')).not.toBeInTheDocument();
    expect(screen.getAllByText('Sophie Martin')).toHaveLength(1);
    expect(screen.getByText('Hi, welcome')).toBeInTheDocument();
  });
});

describe('SimulationTranscriptionArea word reveal', () => {
  const text = 'Quelle compétence avez-vous développée ?';
  const turns = [
    { isIA: false, text: 'Hello there' },
    { isIA: true, text },
  ];
  const reveal = (shown: number) => ({
    text,
    words: text.split(' '),
    shown,
  });

  it('writes the words said and keeps a placeholder bar for the rest', () => {
    render(
      <SimulationTranscriptionArea transcriptions={turns} reveal={reveal(2)} />,
    );

    const words = screen
      .getByTestId('revealing-text')
      .querySelectorAll('[data-revealed]');
    expect(words).toHaveLength(5);
    expect(words[1]).toHaveAttribute('data-revealed', 'true');
    expect(words[2]).toHaveAttribute('data-revealed', 'false');
    expect(words[2]).toHaveClass('text-transparent');
  });

  it('gives screen readers the full text once', () => {
    render(
      <SimulationTranscriptionArea transcriptions={turns} reveal={reveal(1)} />,
    );

    expect(screen.getByTestId('revealing-text')).toHaveAttribute(
      'aria-hidden',
      'true',
    );
    expect(screen.getByText(text)).toHaveClass('sr-only');
  });

  it('shows plain text with reduced motion', () => {
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: query.includes('reduce'),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }));
    render(
      <SimulationTranscriptionArea transcriptions={turns} reveal={reveal(1)} />,
    );

    expect(screen.queryByTestId('revealing-text')).not.toBeInTheDocument();
    vi.unstubAllGlobals();
  });

  it('shows plain text when the reveal is for another turn', () => {
    render(
      <SimulationTranscriptionArea
        transcriptions={turns}
        reveal={{ ...reveal(1), text: 'Autre chose' }}
      />,
    );

    expect(screen.queryByTestId('revealing-text')).not.toBeInTheDocument();
    expect(screen.getByText(text)).not.toHaveClass('sr-only');
  });
});
