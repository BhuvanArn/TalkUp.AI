import { useInterview } from '@/services/ai/hooks';
import {
  useApplicationSimulations,
  useApplications,
  useRoadmap,
} from '@/services/applications/hooks';
import type { SimulationSummary } from '@/services/applications/types';
import {
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRouter,
} from '@tanstack/react-router';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { useState } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { SimulationAnalytics } from '.';

vi.mock('@/services/applications/hooks', () => ({
  useApplications: vi.fn(),
  useApplicationSimulations: vi.fn(),
  useRoadmap: vi.fn(),
}));
vi.mock('@/services/ai/hooks', () => ({ useInterview: vi.fn() }));

const answer = (transcription: string, overallScore: number) => ({
  transcription,
  overallScore,
  clarityScore: overallScore,
  politenessScore: 88,
  vocabularyScore: 63,
  fillers: [] as string[],
  tics: [] as string[],
  advice: ['Conseil.'],
});

const latest: SimulationSummary = {
  interviewId: 'i2',
  createdAt: '2026-12-13T12:00:00.000Z',
  personaId: 'marc-bernard',
  status: 'completed',
  durationSeconds: 750,
  analysis: {
    overallScore: 71,
    clarityScore: 74,
    politenessScore: 88,
    vocabularyScore: 63,
    summaryAdvice: ['Ralentissez.'],
    answers: [
      {
        ...answer('Euh, du coup le taux a monté.', 72),
        fillers: ['euh', 'du coup'],
        tics: ['du coup'],
      },
      answer('Je montre le problème.', 90),
      answer('Oui.', 40),
      answer('Une quatrième réponse.', 75),
    ],
  },
};

const first: SimulationSummary = {
  ...latest,
  interviewId: 'i1',
  createdAt: '2026-12-02T12:00:00.000Z',
  personaId: 'sophie-martin',
  analysis: { ...latest.analysis!, overallScore: 58 },
};

const unanalyzed: SimulationSummary = {
  ...latest,
  interviewId: 'i0',
  createdAt: '2026-12-01T12:00:00.000Z',
  personaId: 'louis-moreau',
  status: 'completed',
  durationSeconds: null,
  analysis: null,
};

const refetch = vi.fn();

const mockSimulations = (state: {
  data?: SimulationSummary[];
  isLoading?: boolean;
  isError?: boolean;
}) =>
  vi.mocked(useApplicationSimulations).mockReturnValue({
    data: state.data,
    isLoading: state.isLoading ?? false,
    isError: state.isError ?? false,
    refetch,
  } as unknown as ReturnType<typeof useApplicationSimulations>);

const mockRoadmap = (topics: object[]) =>
  vi.mocked(useRoadmap).mockReturnValue({
    data: { topics },
  } as unknown as ReturnType<typeof useRoadmap>);

const mockInterview = (state: Record<string, unknown>) =>
  vi
    .mocked(useInterview)
    .mockReturnValue({ refetch, ...state } as unknown as ReturnType<
      typeof useInterview
    >);

const renderPage = async () => {
  const router = createRouter({
    routeTree: createRootRoute({
      component: () => <SimulationAnalytics applicationId="app-1" />,
    }),
    history: createMemoryHistory(),
  });
  await act(async () => {
    render(<RouterProvider router={router} />);
  });
};

describe('SimulationAnalytics', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(useApplications).mockReturnValue({
      data: [{ applicationId: 'app-1', companyName: 'Qonto' }],
    } as unknown as ReturnType<typeof useApplications>);
    mockSimulations({ data: [latest, first, unanalyzed] });
    mockInterview({ isLoading: true });
    mockRoadmap([]);
  });

  it('says that the only one, cut short, is being studied', async () => {
    mockSimulations({
      data: [{ ...unanalyzed, status: 'cancelled', pathReviewPending: true }],
    });
    await renderPage();
    expect(screen.getByRole('status')).toHaveTextContent(
      /^We’re studying your last simulation\./,
    );
    expect(
      screen.getByRole('link', { name: 'See my path' }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('link', { name: 'Start a simulation' }),
    ).not.toBeInTheDocument();
  });

  it('still leads to the path once that one has been studied', async () => {
    mockSimulations({
      data: [{ ...unanalyzed, status: 'cancelled', pathReviewPending: true }],
    });
    const Again = () => {
      const [, again] = useState(0);
      return (
        <>
          <button type="button" onClick={() => again((n) => n + 1)}>
            Read again
          </button>
          <SimulationAnalytics applicationId="app-1" />
        </>
      );
    };
    const router = createRouter({
      routeTree: createRootRoute({ component: Again }),
      history: createMemoryHistory(),
    });
    await act(async () => {
      render(<RouterProvider router={router} />);
    });
    mockSimulations({ data: [] });
    fireEvent.click(screen.getByRole('button', { name: 'Read again' }));
    expect(screen.getByRole('status')).toHaveTextContent(
      /^We’ve finished studying your last simulation\./,
    );
    expect(
      screen.getByRole('link', { name: 'See my path' }),
    ).toBeInTheDocument();
  });

  describe('what it changes on the path', () => {
    const topic = (title: string, interview_id: string, verdict: string) => ({
      title,
      practice: { interview_id, verdict, feedback: `About ${title}.` },
    });

    it('lists the steps this simulation touched and leads to the path', async () => {
      mockRoadmap([
        topic('SQL', 'i2', 'solid'),
        topic('Kafka', 'i2', 'to_improve'),
        topic('Incident', 'i1', 'solid'),
        { title: 'Company' },
      ]);
      await renderPage();
      const card = screen.getByRole('region', { name: 'On your path' });
      expect(
        within(card)
          .getAllByRole('listitem')
          .map((item) => item.textContent),
      ).toEqual(['SQLSolidAbout SQL.', 'KafkaTo work onAbout Kafka.']);
      expect(
        within(card).getByRole('link', { name: 'See my path' }),
      ).toHaveAttribute('href', '/applications/app-1/roadmap');
      expect(screen.getByRole('status')).toHaveTextContent(
        'Your path is up to date.',
      );
    });

    it('waits for the verdicts, in words', async () => {
      mockSimulations({ data: [{ ...latest, pathReviewPending: true }] });
      mockRoadmap([topic('SQL', 'i2', 'solid')]);
      await renderPage();
      expect(screen.getByRole('status')).toHaveTextContent(
        /matching your answers to the steps/,
      );
      expect(screen.queryByText('On your path')).not.toBeInTheDocument();
    });

    it('stays on screen when a later read fails', async () => {
      mockSimulations({
        data: [{ ...latest, pathReviewPending: true }],
        isError: true,
      });
      await renderPage();
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
      expect(screen.getByRole('status')).toHaveTextContent(/matching your/);
    });

    it('reads no roadmap, which could generate it, without a simulation', async () => {
      mockSimulations({ data: [] });
      await renderPage();
      expect(useRoadmap).toHaveBeenLastCalledWith('app-1', { enabled: false });
    });

    it('stays out of the way when no step was touched', async () => {
      mockRoadmap([topic('SQL', 'i1', 'solid')]);
      await renderPage();
      expect(screen.queryByText('On your path')).not.toBeInTheDocument();
      expect(screen.getByRole('status')).toBeEmptyDOMElement();
    });
  });

  it('shows the latest simulation with its best answers first', async () => {
    await renderPage();

    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
      'Simulation of Dec 13 with Marc Bernard',
    );
    expect(screen.getByText('13 min · 4 answers')).toBeInTheDocument();
    const answers = within(screen.getByRole('tabpanel'))
      .getAllByRole('heading', { level: 2 })
      .map((heading) => heading.textContent);
    expect(answers).toEqual(['Answer 2', 'Answer 4', 'Answer 1']);
    expect(
      screen.getByText('+13 since your 1st simulation for Qonto'),
    ).toBeInTheDocument();
    expect(screen.getByText('Your 3 simulations')).toBeInTheDocument();
  });

  it('lists only answers from the good mark as what worked', async () => {
    mockSimulations({
      data: [
        {
          ...latest,
          analysis: {
            ...latest.analysis!,
            answers: [answer('Oui.', 69), answer('Non.', 70)],
          },
        },
      ],
    });
    await renderPage();

    expect(
      within(screen.getByRole('tabpanel'))
        .getAllByRole('heading', { level: 2 })
        .map((heading) => heading.textContent),
    ).toEqual(['Answer 2']);
  });

  it('says when no answer reaches the good mark', async () => {
    mockSimulations({
      data: [
        {
          ...latest,
          analysis: { ...latest.analysis!, answers: [answer('Oui.', 69)] },
        },
      ],
    });
    await renderPage();
    const panel = screen.getByRole('tabpanel');

    expect(panel).toHaveTextContent(
      'No answer in this simulation reaches 70/100 yet: keep practising.',
    );
    expect(within(panel).queryByRole('article')).not.toBeInTheDocument();
    expect(
      within(panel).queryByText(/Written remarks/),
    ).not.toBeInTheDocument();
  });

  it('announces the written remarks as coming soon', async () => {
    await renderPage();
    const panel = screen.getByRole('tabpanel');

    expect(
      within(panel).getByText(
        'Written remarks on your strengths: coming soon.',
      ),
    ).toBeInTheDocument();
    expect(panel).toHaveTextContent('Your best answers, from 70/100.');
  });

  it('underlines the strengths in green and lists them', async () => {
    mockSimulations({
      data: [
        {
          ...latest,
          analysis: {
            ...latest.analysis!,
            answers: [
              {
                ...answer('Euh, bonjour, le taux d’activation monte.', 45),
                fillers: ['euh'],
                strengths: [
                  'Bonjour',
                  'activation',
                  'euh',
                  'tau',
                  'bonjour',
                  'Activation',
                ],
              },
              answer('Oui.', 40),
            ],
          },
        },
      ],
    });
    await renderPage();
    const panel = screen.getByRole('tabpanel');

    // Below 70, but it has strengths: it is part of what worked.
    expect(within(panel).getAllByRole('article')).toHaveLength(1);
    // The filler of this answer is explained in « To work on », not here.
    const marks = [...panel.querySelectorAll('mark')];
    expect(marks.map((mark) => mark.textContent)).toEqual([
      'bonjour',
      'activation',
    ]);
    expect(marks[0]).toHaveClass('bg-success-weak');
    expect(marks[1]).toHaveClass('bg-success-weak');
    expect(
      within(panel).getByText('Strengths: “Bonjour”, “activation”'),
    ).toBeInTheDocument();
    expect(panel).toHaveTextContent(
      'The words that work for you are underlined in green.',
    );

    fireEvent.click(screen.getByRole('tab', { name: 'To work on' }));
    const toWork = screen.getByRole('tabpanel');
    expect(toWork.querySelector('.bg-success-weak')).toBeNull();
    expect(toWork.querySelector('mark')).toHaveTextContent('Euh');
    expect(within(toWork).getByText('Filler words: “euh”')).toBeInTheDocument();
  });

  it('shows every answer with a strength, beyond the cap of good answers', async () => {
    const withStrength = (text: string, score: number) => ({
      ...answer(text, score),
      strengths: ['merci'],
    });
    mockSimulations({
      data: [
        {
          ...latest,
          analysis: {
            ...latest.analysis!,
            answers: [
              answer('Première bonne réponse.', 90),
              answer('Deuxième bonne réponse.', 85),
              answer('Troisième bonne réponse.', 80),
              answer('Quatrième bonne réponse.', 75),
              withStrength('Merci pour la question.', 30),
              withStrength('Merci encore.', 20),
            ],
          },
        },
      ],
    });
    await renderPage();
    const panel = screen.getByRole('tabpanel');

    // Three good answers without strength, plus both answers with one.
    expect(within(panel).getAllByRole('article')).toHaveLength(5);
    expect(panel).not.toHaveTextContent('Quatrième bonne réponse.');
    expect(panel).toHaveTextContent('Merci encore.');
    expect(panel).not.toHaveTextContent('Your best answers');
    expect(panel).toHaveTextContent(
      'Your answers from 70/100, and those where a strength stands out.',
    );
    expect(panel).toHaveTextContent(
      'The words that work for you are underlined in green.',
    );
  });

  it.each(['cancelled', 'expired', 'in_progress'] as const)(
    'marks a %s simulation as interrupted, in the list and the header',
    async (status) => {
      mockSimulations({ data: [{ ...latest, status }] });
      await renderPage();

      expect(screen.getAllByText('Interrupted')).toHaveLength(2);
      expect(
        screen.getByRole('button', { name: /Interrupted/ }),
      ).toBeInTheDocument();
    },
  );

  it('does not mark a completed simulation', async () => {
    mockSimulations({ data: [latest] });
    await renderPage();

    expect(screen.queryByText('Interrupted')).not.toBeInTheDocument();
  });

  it('names the application as the user renamed it', async () => {
    vi.mocked(useApplications).mockReturnValue({
      data: [
        {
          applicationId: 'app-1',
          companyName: 'Qonto',
          customName: 'Dream job',
        },
      ],
    } as unknown as ReturnType<typeof useApplications>);
    await renderPage();

    expect(
      screen.getByText('+13 since your 1st simulation for Dream job'),
    ).toBeInTheDocument();
  });

  it('lists answers to work on with their flagged words and advice', async () => {
    await renderPage();
    fireEvent.click(screen.getByRole('tab', { name: 'To work on' }));
    const panel = screen.getByRole('tabpanel');

    expect(
      within(panel)
        .getAllByRole('article')
        .map((card) => within(card).getByRole('heading').textContent),
    ).toEqual(['Answer 1', 'Answer 3']);
    expect(
      [...panel.querySelectorAll('mark')].map((mark) => mark.textContent),
    ).toEqual(['Euh', 'du coup']);
    expect(within(panel).getByText('Filler words: “euh”')).toBeInTheDocument();
    expect(
      within(panel).getByText('Verbal tics: “du coup”'),
    ).toBeInTheDocument();
    expect(within(panel).getByText('Ralentissez.')).toBeInTheDocument();
  });

  it('says when nothing needs work', async () => {
    mockSimulations({
      data: [
        {
          ...latest,
          analysis: {
            ...latest.analysis!,
            summaryAdvice: [],
            answers: [answer('Très bien.', 80)],
          },
        },
      ],
    });
    await renderPage();
    fireEvent.click(screen.getByRole('tab', { name: 'To work on' }));

    expect(
      screen.getByText(/No filler word or verbal tic/),
    ).toBeInTheDocument();
  });

  it('moves between tabs with the keyboard', async () => {
    await renderPage();
    const worked = screen.getByRole('tab', { name: 'What worked' });

    fireEvent.keyDown(worked, { key: 'ArrowLeft' });
    const transcript = screen.getByRole('tab', { name: 'Full transcript' });
    expect(transcript).toHaveAttribute('aria-selected', 'true');
    expect(transcript).toHaveFocus();
    fireEvent.keyDown(transcript, { key: 'Home' });
    expect(worked).toHaveAttribute('aria-selected', 'true');
  });

  it('shows the transcript with its speakers', async () => {
    mockInterview({
      data: {
        interview_id: 'i2',
        transcripts: [
          { transcript_id: 't1', content: 'Présentez-vous.', who_stated: 'ai' },
          { transcript_id: 't2', content: 'Camille.', who_stated: 'user' },
        ],
      },
    });
    await renderPage();
    fireEvent.click(screen.getByRole('tab', { name: 'Full transcript' }));
    const panel = screen.getByRole('tabpanel');

    expect(useInterview).toHaveBeenCalledWith('i2');
    const lines = within(panel).getAllByRole('listitem');
    expect(lines.map((line) => line.textContent)).toEqual([
      'Marc BernardPrésentez-vous.',
      'YouCamille.',
    ]);
    // The recruiter is set back, the candidate is not.
    expect(lines[0]).toHaveClass('border-l-2');
    expect(lines[1]).not.toHaveClass('border-l-2');
    expect(within(panel).getByText('Marc Bernard')).toBeInTheDocument();
    expect(within(panel).getByText('You')).toBeInTheDocument();
  });

  it.each([
    [{ isLoading: true }, 'Loading the transcript…'],
    [{ isError: true }, 'The transcript could not be loaded.'],
    [
      { data: { transcripts: [] } },
      'Nothing was transcribed during this simulation.',
    ],
  ])('covers the transcript state %#', async (state, text) => {
    mockInterview(state);
    await renderPage();
    fireEvent.click(screen.getByRole('tab', { name: 'Full transcript' }));

    expect(screen.getByText(text)).toBeInTheDocument();
  });

  it('switches to the simulation picked in the list', async () => {
    await renderPage();
    fireEvent.click(screen.getByRole('button', { name: /Dec 2 · Sophie/ }));

    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
      'Simulation of Dec 2 with Sophie Martin',
    );
    expect(screen.queryByText(/since your 1st/)).not.toBeInTheDocument();
  });

  it('explains a simulation without analysis and hides the score', async () => {
    await renderPage();
    fireEvent.click(screen.getByRole('button', { name: /Dec 1 · Louis/ }));

    expect(
      screen.getByText('No analysis for this simulation'),
    ).toBeInTheDocument();
    expect(screen.queryByText('Speaking score')).not.toBeInTheDocument();
    expect(screen.queryByRole('tablist')).not.toBeInTheDocument();
  });

  it('says a simulation was cut short, in the list and the detail', async () => {
    mockSimulations({ data: [{ ...latest, status: 'expired' }, first] });
    await renderPage();
    expect(screen.getAllByText('Interrupted')).toHaveLength(2);
  });

  it('offers to start a simulation when there is none', async () => {
    mockSimulations({ data: [] });
    await renderPage();

    expect(
      screen.getByRole('link', { name: 'Start a simulation' }),
    ).toHaveAttribute('href', '/applications/app-1/simulations');
  });

  it('shows a loading state', async () => {
    mockSimulations({ isLoading: true });
    await renderPage();

    expect(screen.getByRole('status')).toHaveTextContent(
      'Loading your simulations…',
    );
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
  });

  it('offers to retry after an error', async () => {
    mockSimulations({ isError: true });
    await renderPage();
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));

    expect(refetch).toHaveBeenCalled();
  });
});
