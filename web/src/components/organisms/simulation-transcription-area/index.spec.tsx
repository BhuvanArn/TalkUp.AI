import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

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
