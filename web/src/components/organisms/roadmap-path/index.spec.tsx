import type { Roadmap, RoadmapTopic } from '@/services/applications/types';
import {
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRouter,
} from '@tanstack/react-router';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { type ComponentProps, type ReactNode, useState } from 'react';
import { describe, expect, it, vi } from 'vitest';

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

  it('says the simulation is being read, until its verdicts land', async () => {
    await renderPath({ simulationsDone: 1, reviewing: true });
    expect(screen.getByRole('status')).toHaveTextContent(
      /reading your last simulation/,
    );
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

  it('dates the interview', async () => {
    await renderPath({ interviewAt: '2026-07-26T10:00:00.000Z' });
    expect(screen.getByText('It’s on Sunday 26 July.')).toBeInTheDocument();
  });

  it('survives an unreadable date', async () => {
    await renderPath({ interviewAt: 'not a date' });
    expect(screen.getByText(/^Set the interview date/)).toBeInTheDocument();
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
