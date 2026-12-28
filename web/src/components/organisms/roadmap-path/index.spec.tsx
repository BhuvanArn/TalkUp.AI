import { PHONE_QUERY } from '@/hooks/ui/useMediaQuery';
import type { Roadmap, RoadmapTopic } from '@/services/applications/types';
import { dateInputToIso, dateToDay } from '@/utils/date-input';
import {
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRouter,
} from '@tanstack/react-router';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { addDays } from 'date-fns';
import { type ComponentProps, type ReactNode, useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { RoadmapPath, RoadmapPathLoading } from './index';

const step = (
  title: string,
  extra: Partial<RoadmapTopic> = {},
): RoadmapTopic => ({
  title,
  priority: 'HIGH',
  rationale: `Why ${title}`,
  gap: false,
  actions: [`Work on ${title}`],
  question: `Question about ${title}?`,
  ready: false,
  ...extra,
});

const practice = (verdict: 'solid' | 'to_improve') => ({
  interview_id: 'i1',
  date: '2026-06-14T10:00:00.000Z',
  verdict,
  quote: 'I know a bit',
  feedback: 'Give an example.',
  answered: false,
});

const roadmap: Roadmap = {
  match_score: 62,
  summary: '',
  strengths: [{ title: 'Linux', evidence: 'Six years of operations.' }],
  topics: [step('Kubernetes'), step('Kafka'), step('Terraform')],
  talking_points: [],
};

/** The interview, as the date field stores it, that many days from today. */
const inDays = (days: number) =>
  dateInputToIso(dateToDay(addDays(new Date(), days)));

type PathProps = ComponentProps<typeof RoadmapPath>;

/** Applies the marks, as the page does through the query cache. */
const Page = (props: Partial<PathProps>) => {
  const [topics, setTopics] = useState((props.roadmap ?? roadmap).topics);
  return (
    <RoadmapPath
      applicationId="app-1"
      interviewAt={null}
      simulationsDone={0}
      onAskTali={vi.fn()}
      onUpdate={vi.fn()}
      {...props}
      roadmap={{ ...(props.roadmap ?? roadmap), topics }}
      onTopicChange={(change) => {
        props.onTopicChange?.(change);
        setTopics((was) =>
          was.map((topic) =>
            topic.title === change.title
              ? {
                  ...topic,
                  ready: change.ready,
                  practice: topic.practice && {
                    ...topic.practice,
                    answered: true,
                  },
                }
              : topic,
          ),
        );
      }}
    />
  );
};

const renderRoot = async (component: () => ReactNode) => {
  const router = createRouter({
    routeTree: createRootRoute({ component }),
    history: createMemoryHistory(),
  });
  await act(async () => {
    await router.load();
  });
  render(<RouterProvider router={router} />);
};

const renderPath = async (props: Partial<PathProps> = {}) => {
  await renderRoot(() => <Page {...props} />);
  await screen.findByTestId('roadmap-path');
};

const toggle = (title: string) =>
  screen.getByRole('button', { name: new RegExp(`^${title}`) });

describe('RoadmapPath after a simulation', () => {
  const reviewed: Roadmap = {
    ...roadmap,
    topics: [
      step('Kubernetes', { ready: true, practice: practice('solid') }),
      step('Kafka', { ready: true, practice: practice('to_improve') }),
      step('Terraform'),
    ],
  };

  it('sums it up and opens the ready step that went badly', async () => {
    await renderPath({ roadmap: reviewed, simulationsDone: 1 });
    expect(screen.getByRole('status')).toHaveTextContent(
      'Your June 14 simulation: 1 solid step, 1 step to work on.',
    );
    expect(screen.getByText('2 of 3 steps ready')).toBeInTheDocument();
    expect(toggle('Kafka')).toHaveAttribute('aria-expanded', 'true');
    expect(toggle('Kubernetes')).toHaveAttribute('aria-expanded', 'false');
  });

  it('takes no mark away from the step that went badly', async () => {
    await renderPath({ roadmap: reviewed, simulationsDone: 1 });
    const dot = toggle('Kafka').closest('li')?.querySelector('[data-rail-dot]');
    expect(dot).toHaveAttribute('data-rail-dot', 'now');
    expect(dot?.querySelector('svg')).toBeInTheDocument();
  });

  it('keeps it ready on demand, and moves the focus on', async () => {
    const onTopicChange = vi.fn();
    await renderPath({ roadmap: reviewed, simulationsDone: 1, onTopicChange });
    fireEvent.click(screen.getByRole('button', { name: 'Keep it ready' }));
    expect(onTopicChange).toHaveBeenCalledWith({ title: 'Kafka', ready: true });
    expect(toggle('Terraform')).toHaveFocus();
    expect(toggle('Kafka')).toHaveAttribute('aria-expanded', 'false');
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
  });

  it('works on it again on demand, and stays on it', async () => {
    await renderPath({ roadmap: reviewed, simulationsDone: 1 });
    fireEvent.click(screen.getByRole('button', { name: 'Work on it again' }));
    expect(toggle('Kafka')).toHaveFocus();
    expect(toggle('Kafka')).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText('1 of 3 steps ready')).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'I’m ready' }),
    ).toBeInTheDocument();
  });

  it('leaves the step being read open when verdicts land on another one', async () => {
    let land = () => {};
    const Live = () => {
      const [topics, setTopics] = useState(roadmap.topics);
      land = () =>
        setTopics(
          roadmap.topics.map((topic) =>
            topic.title === 'Kafka'
              ? { ...topic, practice: practice('to_improve') }
              : topic,
          ),
        );
      return (
        <RoadmapPath
          applicationId="app-1"
          interviewAt={null}
          simulationsDone={1}
          onAskTali={vi.fn()}
          onUpdate={vi.fn()}
          onTopicChange={vi.fn()}
          roadmap={{ ...roadmap, topics }}
        />
      );
    };
    await renderRoot(Live);
    const button = await screen.findByRole('button', { name: 'I’m ready' });
    button.focus();

    act(() => land());
    expect(toggle('Kafka')).toHaveAttribute('aria-expanded', 'true');
    expect(toggle('Kubernetes')).toHaveAttribute('aria-expanded', 'true');
    expect(button).toHaveFocus();
  });

  it('opens no step on the day when verdicts land', async () => {
    let land = () => {};
    const Live = () => {
      const [topics, setTopics] = useState(roadmap.topics);
      land = () =>
        setTopics(
          roadmap.topics.map((topic) =>
            topic.title === 'Kafka'
              ? { ...topic, practice: practice('to_improve') }
              : topic,
          ),
        );
      return (
        <RoadmapPath
          applicationId="app-1"
          interviewAt={inDays(0)}
          simulationsDone={1}
          onAskTali={vi.fn()}
          onUpdate={vi.fn()}
          onTopicChange={vi.fn()}
          onShowTalkingPoints={vi.fn()}
          roadmap={{ ...roadmap, topics }}
        />
      );
    };
    await renderRoot(Live);
    await screen.findByRole('heading', { name: /^It’s today/ });

    act(() => land());
    for (const { title } of roadmap.topics) {
      expect(toggle(title)).toHaveAttribute('aria-expanded', 'false');
    }
  });

  it('says the simulation is being read, until its verdicts land', async () => {
    await renderPath({ simulationsDone: 1, reviewingId: 'i1' });
    expect(screen.getByRole('status')).toHaveTextContent(
      /^We’re studying your last simulation\./,
    );
    expect(
      screen.getByText(/You have done a simulation\. We’re studying/),
    ).toBeInTheDocument();
  });

  const done = roadmap.topics.map((topic, i) => ({ ...topic, ready: i < 2 }));

  it('asks for no other simulation while one that does not count is read', async () => {
    await renderPath({
      roadmap: { ...roadmap, topics: done },
      reviewingId: 'i1',
    });
    expect(
      screen.getByRole('button', { name: 'Now: Terraform' }),
    ).toBeInTheDocument();
    // Nothing to see there yet.
    expect(
      screen.queryByRole('link', { name: 'See your results' }),
    ).not.toBeInTheDocument();
  });

  /** A reading that ends while the user is on the page. */
  const renderReading = async (after: RoadmapTopic[], before = done) => {
    let set: (state: { topics: RoadmapTopic[]; reviewingId?: string }) => void;
    const Live = () => {
      const [state, setState] = useState<{
        topics: RoadmapTopic[];
        reviewingId?: string;
      }>({ topics: before, reviewingId: 'i1' });
      set = setState;
      return (
        <RoadmapPath
          applicationId="app-1"
          interviewAt={null}
          simulationsDone={0}
          reviewingId={state.reviewingId}
          onAskTali={vi.fn()}
          onUpdate={vi.fn()}
          onTopicChange={vi.fn()}
          roadmap={{ ...roadmap, topics: state.topics }}
        />
      );
    };
    await renderRoot(Live);
    const button = await screen.findByRole('button', { name: 'I’m ready' });
    button.focus();
    // As on the page: the verdicts are there before the reading is over.
    act(() => set({ topics: after, reviewingId: 'i1' }));
    act(() => set({ topics: after }));
    return {
      button,
      show: (topics: RoadmapTopic[]) => act(() => set({ topics })),
    };
  };

  it('says so when the simulation gave no verdict, and closes nothing', async () => {
    const { button } = await renderReading(done);
    expect(screen.getByRole('status')).toHaveTextContent(
      'Your last simulation gave no verdict on your steps.',
    );
    expect(toggle('Terraform')).toHaveAttribute('aria-expanded', 'true');
    expect(button).toHaveFocus();
  });

  it('gives the verdicts of another simulation, read elsewhere, after that', async () => {
    const { show } = await renderReading(done);
    show(
      done.map((topic, i) =>
        i === 2
          ? {
              ...topic,
              practice: { ...practice('to_improve'), interview_id: 'i2' },
            }
          : topic,
      ),
    );
    expect(screen.getByRole('status')).toHaveTextContent(
      'Your June 14 simulation: 1 step to work on.',
    );
  });

  it('gives the verdicts once the reading is over', async () => {
    await renderReading(
      done.map((topic, i) =>
        i === 0 ? { ...topic, practice: practice('to_improve') } : topic,
      ),
    );
    expect(screen.getByRole('status')).toHaveTextContent(
      'Your June 14 simulation: 1 step to work on.',
    );
    expect(toggle('Terraform')).toHaveAttribute('aria-expanded', 'true');
  });

  it('gives them too when they were there before the page', async () => {
    const landed = done.map((topic, i) =>
      i === 2 ? { ...topic, practice: practice('to_improve') } : topic,
    );
    await renderReading(landed, landed);
    expect(screen.getByRole('status')).toHaveTextContent(
      'Your June 14 simulation: 1 step to work on.',
    );
  });

  it('counts a simulation that left a verdict, however short', async () => {
    await renderPath({
      roadmap: {
        ...roadmap,
        topics: done.map((topic, i) =>
          i === 0 ? { ...topic, practice: practice('solid') } : topic,
        ),
      },
    });
    expect(
      screen.getByRole('button', { name: 'Now: Terraform' }),
    ).toBeInTheDocument();
    expect(screen.getByText(/1 simulation done/)).toBeInTheDocument();
  });
});

describe('RoadmapPath', () => {
  it('goes from the strengths to the interview, the simulation after two steps', async () => {
    await renderPath();
    const headings = within(screen.getByTestId('roadmap-path'))
      .getAllByRole('heading', { level: 3 })
      .map((heading) => heading.textContent);
    expect(headings).toEqual([
      expect.stringMatching(/^Kubernetes/),
      expect.stringMatching(/^Kafka/),
      'A simulation with the recruiter',
      expect.stringMatching(/^Terraform/),
    ]);
    const groups = within(screen.getByTestId('roadmap-path'))
      .getAllByRole('heading', { level: 2 })
      .map((heading) => heading.textContent);
    expect(groups).toEqual([
      expect.stringMatching(/^Your strength for this job/),
      'First, your 2 priorities',
      'Then, test yourself',
      'After that, to go further',
      'Your interview',
    ]);
  });

  it('opens the one step to do now, and leaves the others closed', async () => {
    await renderPath();
    expect(toggle('Kubernetes')).toHaveAttribute('aria-expanded', 'true');
    expect(toggle('Kafka')).toHaveAttribute('aria-expanded', 'false');
    expect(screen.getAllByText('Do this now')).toHaveLength(1);
    expect(screen.getByText('3 steps to prepare')).toBeInTheDocument();
  });

  it('names the step to do now in the header, and leads to it', async () => {
    await renderPath();
    // Even when the step was closed by hand.
    fireEvent.click(toggle('Kubernetes'));
    fireEvent.click(screen.getByRole('button', { name: 'Now: Kubernetes' }));
    expect(toggle('Kubernetes')).toHaveFocus();
    expect(toggle('Kubernetes')).toHaveAttribute('aria-expanded', 'true');

    fireEvent.click(screen.getByRole('button', { name: 'I’m ready' }));
    fireEvent.click(screen.getByRole('button', { name: 'I’m ready' }));
    fireEvent.click(
      screen.getByRole('button', {
        name: 'Now: A simulation with the recruiter',
      }),
    );
    expect(
      screen.getByRole('heading', { name: 'A simulation with the recruiter' }),
    ).toHaveFocus();
  });

  it('opens a step out of turn: nothing is locked', async () => {
    await renderPath();
    fireEvent.click(toggle('Terraform'));
    expect(screen.getByText('Work on Terraform')).toBeInTheDocument();
    // The step to do now stays open too.
    expect(screen.getByText('Work on Kubernetes')).toBeInTheDocument();
  });

  it('closes a step marked ready and moves on to the next one', async () => {
    const onTopicChange = vi.fn();
    await renderPath({ onTopicChange });
    fireEvent.click(screen.getByRole('button', { name: 'I’m ready' }));

    expect(onTopicChange).toHaveBeenCalledWith({
      title: 'Kubernetes',
      ready: true,
    });
    expect(screen.getByText('1 of 3 steps ready')).toBeInTheDocument();
    expect(toggle('Kubernetes')).toHaveAttribute('aria-expanded', 'false');
    expect(toggle('Kafka')).toHaveAttribute('aria-expanded', 'true');
    expect(toggle('Kafka')).toHaveFocus();
  });

  it('leads to the simulation once the priorities are ready', async () => {
    await renderPath({
      roadmap: {
        ...roadmap,
        topics: [step('Kubernetes', { ready: true }), step('Kafka'), step('C')],
      },
    });
    fireEvent.click(screen.getByRole('button', { name: 'I’m ready' }));
    expect(
      screen.getByRole('heading', {
        name: 'A simulation with the recruiter',
      }),
    ).toHaveFocus();
    expect(
      screen.getByRole('link', { name: 'Start simulation' }),
    ).toHaveAttribute('href', '/applications/app-1/simulations');
  });

  it('keeps the focus on a step marked out of turn', async () => {
    await renderPath();
    fireEvent.click(toggle('Terraform'));
    const article = screen.getByRole('article', { name: 'Terraform' });
    fireEvent.click(within(article).getByRole('button', { name: 'I’m ready' }));
    expect(toggle('Terraform')).toHaveFocus();
    expect(toggle('Kubernetes')).toHaveTextContent('Do this now');
  });

  it('links the results of the simulations already done', async () => {
    await renderPath({ simulationsDone: 2 });
    expect(screen.getByText(/2 simulations done/)).toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: 'See your results' }),
    ).toHaveAttribute('href', '/applications/app-1/analytics');
  });

  it('says the candidate is ready only once everything is done', async () => {
    const topics = ['Kubernetes', 'Kafka', 'Terraform'].map((title) =>
      step(title, { ready: true }),
    );
    await renderPath({ roadmap: { ...roadmap, topics }, simulationsDone: 1 });
    expect(
      screen.getByRole('heading', { name: 'You are ready for your interview' }),
    ).toBeInTheDocument();
    expect(screen.queryByText('Do this now')).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /^Now:/ }),
    ).not.toBeInTheDocument();
  });

  it('shows what each strength rests on', async () => {
    await renderPath();
    expect(
      screen.queryByText('Six years of operations.'),
    ).not.toBeInTheDocument();
    fireEvent.click(
      screen.getByRole('button', { name: /your strength for this job/i }),
    );
    expect(screen.getByText('Six years of operations.')).toBeInTheDocument();
  });

  it('offers to complete a path written before the how-to', async () => {
    const onUpdate = vi.fn();
    const topics = [step('Kubernetes', { actions: [], question: '' })];
    await renderPath({
      roadmap: { ...roadmap, topics, strengths: [] },
      onUpdate,
      updateFailed: true,
    });
    fireEvent.click(screen.getByRole('button', { name: /complete the path/i }));
    expect(onUpdate).toHaveBeenCalledOnce();
    expect(screen.getByRole('alert')).toHaveTextContent(/regenerate/i);
  });

  it('comes back to the step whose mark was not saved, and says so there', async () => {
    let fail = () => {};
    const Failing = () => {
      const [failedTitles, setFailedTitles] = useState<string[]>([]);
      fail = () => setFailedTitles(['Kubernetes']);
      return <Page failedTitles={failedTitles} />;
    };
    await renderRoot(Failing);
    fireEvent.click(await screen.findByRole('button', { name: 'I’m ready' }));
    expect(toggle('Kafka')).toHaveFocus();
    act(() => fail());
    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent('Couldn’t save that change. Try again.');
    expect(alert.closest('article')).toContainElement(toggle('Kubernetes'));
    expect(toggle('Kubernetes')).toHaveFocus();
  });

  it('opens a step whose mark failed out of turn: its button is there', async () => {
    await renderPath({ failedTitles: ['Terraform'] });
    expect(toggle('Terraform')).toHaveAttribute('aria-expanded', 'true');
  });

  it('gives the focus back to the button when completing fails', async () => {
    const bare = {
      ...roadmap,
      topics: [step('A', { actions: [], question: '' })],
    };
    let set: (state: Partial<PathProps>) => void = () => {};
    const Failing = () => {
      const [state, setState] = useState<Partial<PathProps>>({});
      set = setState;
      return <Page roadmap={bare} {...state} />;
    };
    await renderRoot(Failing);
    const button = await screen.findByRole('button', {
      name: /complete the path/i,
    });
    act(() => button.focus());
    act(() => set({ updating: true }));
    // What a browser does with a focused button that gets disabled.
    act(() => button.blur());
    act(() => set({ updating: false, updateFailed: true }));
    expect(button).toHaveFocus();
  });

  it('keeps open a step to work on again', async () => {
    await renderPath({
      roadmap: {
        ...roadmap,
        topics: [step('A'), step('B'), step('C', { ready: true })],
      },
    });
    fireEvent.click(toggle('C'));
    fireEvent.click(screen.getByRole('button', { name: /work on it again/i }));
    expect(toggle('C')).toHaveAttribute('aria-expanded', 'true');
    expect(toggle('C')).toHaveFocus();
  });

  it('goes to the step to do now once the path is completed', async () => {
    const bare = {
      ...roadmap,
      topics: [step('A', { actions: [], question: '' })],
    };
    const path = (value: Roadmap) => (
      <RoadmapPath
        applicationId="app-1"
        interviewAt={null}
        simulationsDone={0}
        onAskTali={vi.fn()}
        onUpdate={vi.fn()}
        onTopicChange={vi.fn()}
        roadmap={value}
      />
    );
    let complete = () => {};
    const Completed = () => {
      const [value, setValue] = useState(bare);
      complete = () => setValue({ ...roadmap, topics: [step('A')] });
      return path(value);
    };
    await renderRoot(Completed);
    (await screen.findByRole('button', { name: /complete the path/i })).focus();
    act(() => complete());
    expect(toggle('A')).toHaveFocus();
  });

  it.each([
    [40, /^It’s on /],
    [0, /^It’s today\.$/],
    [-2, /^It was on /],
  ])('dates the interview, %i days away', async (days, text) => {
    await renderPath({ interviewAt: inDays(days) });
    expect(screen.getByText(text)).toBeInTheDocument();
  });

  it('survives an unreadable date', async () => {
    await renderPath({ interviewAt: 'not a date' });
    expect(screen.getByText(/^Add its date at the top/)).toBeInTheDocument();
  });
});

describe('RoadmapPath, when the interview is close', () => {
  afterEach(() => vi.unstubAllGlobals());

  const heading = (name: string) => screen.getByRole('heading', { name });
  const topics = ['A', 'B', 'C', 'D', 'E'].map((title) => step(title));
  const ready = (count: number) =>
    topics.map((topic, i) => ({ ...topic, ready: i < count }));

  it('says where to start, and keeps the whole path', async () => {
    await renderPath({
      roadmap: { ...roadmap, topics },
      interviewAt: inDays(2),
    });
    expect(
      heading('2 days left: start with what matters most'),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        'Work on your 2 priorities, then run a simulation. The 3 other steps are below, if you have time.',
      ),
    ).toBeInTheDocument();
    expect(heading('After that, if you have time')).toBeInTheDocument();
    // The count stays in words: the segments are drawn only.
    expect(screen.getByText('5 steps to prepare')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Now: A' })).toBeInTheDocument();
    for (const { title } of topics) expect(toggle(title)).toBeInTheDocument();
  });

  it.each([
    [1, 1, 0, 'It’s tomorrow: start with what matters most'],
    [3, 2, 0, '3 days left: test yourself'],
    [3, 2, 1, '3 days left: the essentials are ready'],
    [1, 5, 1, '5 of 5 steps ready'],
    [4, 0, 0, '5 steps to prepare'],
    [-1, 0, 0, '5 steps to prepare'],
  ])(
    'follows what is done: %i days left, %i steps ready, %i simulations',
    async (days, done, simulationsDone, title) => {
      await renderPath({
        roadmap: { ...roadmap, topics: ready(done) },
        interviewAt: inDays(days),
        simulationsDone,
      });
      expect(heading(title)).toBeInTheDocument();
    },
  );

  it.each([
    [1, 0, /^Work on your priority, then run a simulation\. The 3 other steps/],
    [1, 1, /^Work on your priority\. The 3 other steps/],
    [2, 0, /^Your priorities are ready: a simulation/],
    [4, 1, /^Your priorities and your simulation are done\. The other step is/],
  ])(
    'advises on what is left: %i steps ready, %i simulations',
    async (done, simulationsDone, text) => {
      await renderPath({
        roadmap: { ...roadmap, topics: ready(done) },
        interviewAt: inDays(2),
        simulationsDone,
      });
      expect(screen.getByText(text)).toBeInTheDocument();
    },
  );

  it.each([
    [
      'contests a priority marked ready',
      ready(2).map((topic, i) =>
        i === 0 ? { ...topic, practice: practice('to_improve') } : topic,
      ),
      'Now: A',
      '2 days left: start with what matters most',
      /^Work on your priority\. The 3 other steps/,
    ],
    [
      'puts a later step before a priority left to do',
      ready(1).map((topic, i) =>
        i === 3 ? { ...topic, practice: practice('to_improve') } : topic,
      ),
      'Now: D',
      '2 days left: go back to what went badly',
      /^Go back to the step that went badly first, then work on your priority\. The 2 other steps/,
    ],
    [
      'contests a later step once the priorities are ready',
      ready(5).map((topic, i) =>
        i === 3 ? { ...topic, practice: practice('to_improve') } : topic,
      ),
      'Now: D',
      '2 days left: go back to what went badly',
      /^Go back to the step that went badly in your simulation\.$/,
    ],
    [
      'contests two later steps before the priorities',
      ready(0).map((topic, i) =>
        i > 2 ? { ...topic, practice: practice('to_improve') } : topic,
      ),
      'Now: D',
      '2 days left: go back to what went badly',
      /^Go back to the 2 steps that went badly first, then work on your 2 priorities\. The other step is/,
    ],
    [
      'contests two later steps once the priorities are ready',
      ready(5).map((topic, i) =>
        i > 2 ? { ...topic, practice: practice('to_improve') } : topic,
      ),
      'Now: D',
      '2 days left: go back to what went badly',
      /^Go back to the 2 steps that went badly in your simulation\.$/,
    ],
    [
      'finds solid a later step not marked yet',
      ready(2).map((topic, i) =>
        i === 2 ? { ...topic, practice: practice('solid') } : topic,
      ),
      'Now: C',
      '2 days left: confirm what is ready',
      /^This step went well in your simulation: mark it ready if you agree\. The 2 other steps/,
    ],
    [
      'finds solid a priority not marked yet',
      ready(0).map((topic, i) =>
        i === 0 ? { ...topic, practice: practice('solid') } : topic,
      ),
      'Now: A',
      '2 days left: start with what matters most',
      /^This step went well.* Work on your priority\. The 3 other steps/,
    ],
    [
      'finds solid the last priority left',
      ready(1).map((topic, i) =>
        i === 1 ? { ...topic, practice: practice('solid') } : topic,
      ),
      'Now: B',
      '2 days left: confirm what is ready',
      /^This step went well in your simulation: mark it ready if you agree\. The 3 other steps/,
    ],
  ])(
    'never calls ready what is left to work on, when a simulation %s',
    async (_, steps, now, title, advice) => {
      await renderPath({
        roadmap: { ...roadmap, topics: steps },
        interviewAt: inDays(2),
        simulationsDone: 1,
      });
      expect(screen.getByRole('button', { name: now })).toBeInTheDocument();
      expect(heading(title)).toBeInTheDocument();
      expect(screen.getByText(advice)).toBeInTheDocument();
    },
  );

  it('leaves out "if you have time" over a later step to go back to', async () => {
    await renderPath({
      roadmap: {
        ...roadmap,
        topics: ready(5).map((topic, i) =>
          i === 3 ? { ...topic, practice: practice('to_improve') } : topic,
        ),
      },
      interviewAt: inDays(2),
      simulationsDone: 1,
    });
    expect(heading('After that, to go further')).toBeInTheDocument();
  });

  it.each([
    [
      'some steps left',
      2,
      /^You have done your simulation.* The 3 other steps/,
    ],
    ['every step ready', 5, /^You have done your simulation.*to review\.$/],
  ])(
    'waits for the results of the simulation, with %s',
    async (_, count, advice) => {
      await renderPath({
        roadmap: { ...roadmap, topics: ready(count) },
        interviewAt: inDays(2),
        reviewingId: 'i1',
      });
      expect(
        heading('2 days left: your results are on their way'),
      ).toBeInTheDocument();
      expect(screen.getByText(advice)).toBeInTheDocument();
    },
  );

  it('keeps the other steps optional on the day, even one that went badly', async () => {
    await renderPath({
      roadmap: {
        ...roadmap,
        topics: ready(5).map((topic, i) =>
          i === 3 ? { ...topic, practice: practice('to_improve') } : topic,
        ),
      },
      interviewAt: inDays(0),
      simulationsDone: 1,
      onShowTalkingPoints: vi.fn(),
    });
    expect(heading('After that, if you have time')).toBeInTheDocument();
  });

  it('asks only to confirm a solid step on the day', async () => {
    await renderPath({
      roadmap: {
        ...roadmap,
        topics: ready(0).map((topic, i) =>
          i === 0 ? { ...topic, practice: practice('solid') } : topic,
        ),
      },
      interviewAt: inDays(0),
      simulationsDone: 1,
    });
    expect(screen.getByText(/^This step went well/)).toBeInTheDocument();
    expect(screen.queryByText(/work on this step/)).not.toBeInTheDocument();
  });

  it('sends to the talking points on the day', async () => {
    const onShowTalkingPoints = vi.fn();
    await renderPath({ interviewAt: inDays(0), onShowTalkingPoints });
    expect(heading('It’s today: go over the essentials')).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /^Now:/ }),
    ).not.toBeInTheDocument();
    // Nothing contradicts it below: no stop to do now, no step open.
    expect(screen.queryByText('Do this now')).not.toBeInTheDocument();
    expect(
      within(screen.getByTestId('roadmap-path')).queryAllByRole('button', {
        expanded: true,
      }),
    ).toHaveLength(0);
    // The header has its own link, besides the one of the last stop.
    const path = screen.getByTestId('roadmap-path');
    const inHeader = screen
      .getAllByRole('button', { name: 'Go over your talking points' })
      .filter((link) => !path.contains(link));
    expect(inHeader).toHaveLength(1);
    fireEvent.click(inHeader[0]);
    expect(onShowTalkingPoints).toHaveBeenCalledOnce();
  });

  it.each([
    ['the simulation is next', 2, 0],
    ['everything is done', 5, 1],
  ])(
    'sends to the talking points on the day when %s',
    async (_, done, simulationsDone) => {
      await renderPath({
        roadmap: { ...roadmap, topics: ready(done) },
        interviewAt: inDays(0),
        simulationsDone,
        onShowTalkingPoints: vi.fn(),
      });
      expect(heading('It’s today: go over the essentials')).toBeInTheDocument();
      expect(screen.queryByText('Do this now')).not.toBeInTheDocument();
    },
  );

  it('gives no advice on a path without steps', async () => {
    await renderPath({
      roadmap: { ...roadmap, topics: [] },
      interviewAt: inDays(2),
    });
    expect(screen.queryByText(/days left|are ready/)).not.toBeInTheDocument();
  });

  it('speaks of a single priority in the singular', async () => {
    await renderPath({
      roadmap: { ...roadmap, topics: ready(1).slice(0, 1) },
      interviewAt: inDays(2),
    });
    expect(screen.getByText(/^Your priority is ready:/)).toBeInTheDocument();
  });

  it.each([
    ['the title, when it is the progress', 10],
    ['the line under the bar, when the title is the deadline', 2],
  ])('announces the progress once, in %s', async (_, days) => {
    await renderPath({ interviewAt: inDays(days) });
    const live = screen.getByText('3 steps to prepare');
    expect(live).toHaveAttribute('aria-live', 'polite');
    expect(document.querySelectorAll('[aria-live]')).toHaveLength(1);
  });

  it('names no strengths on the day when the path has none', async () => {
    await renderPath({
      roadmap: { ...roadmap, strengths: [] },
      interviewAt: inDays(0),
      onShowTalkingPoints: vi.fn(),
    });
    expect(screen.getByText(/^Your talking points are enough\./)).toBeVisible();
  });

  it('keeps the step to do now on the day without talking points', async () => {
    await renderPath({
      roadmap: { ...roadmap, topics: ready(1) },
      interviewAt: inDays(0),
    });
    expect(
      screen.getByText(/^Go over what you have prepared\./),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Now:/ })).toBeInTheDocument();
  });

  it('asks to go over nothing on the day when nothing is prepared', async () => {
    await renderPath({ interviewAt: inDays(0) });
    expect(
      heading('It’s today: stick to what matters most'),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/^If you have a moment left, work on this step/),
    ).toBeInTheDocument();
    expect(screen.queryByText(/^Go over/)).not.toBeInTheDocument();
  });

  it.each([
    ['before the path on a computer', false],
    ['after it on a phone', true],
  ])('shows the page actions %s', async (_, phone) => {
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: phone && query === PHONE_QUERY,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }));
    await renderPath({ toolbar: <button type="button">My notes</button> });
    const order = screen
      .getByRole('button', { name: 'My notes' })
      .compareDocumentPosition(screen.getByTestId('roadmap-path'));
    expect(order).toBe(
      phone
        ? Node.DOCUMENT_POSITION_PRECEDING
        : Node.DOCUMENT_POSITION_FOLLOWING,
    );
  });
});

describe('RoadmapPathLoading', () => {
  it('says what each step will hold, its dots lighting up in turn', () => {
    render(<RoadmapPathLoading interviewAt={null} />);
    const stops = within(
      screen.getByTestId('roadmap-path-loading'),
    ).getAllByRole('listitem');
    expect(stops).toHaveLength(4);
    expect(stops[0]).toHaveTextContent(
      'The gaps between your CV and the offer',
    );
    expect(stops[3]).toHaveTextContent('Your interview');
    const delays = stops
      .slice(0, 3)
      .map(
        (stop) =>
          stop.querySelector<HTMLElement>('[data-rail-dot]')?.style
            .animationDelay,
      );
    expect(delays).toEqual(['0s', '0.6s', '1.2s']);
  });
});
