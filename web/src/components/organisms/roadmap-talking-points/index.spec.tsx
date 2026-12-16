import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { RoadmapTalkingPoints } from './index';

const points = [
  {
    mission: 'Own the component library',
    angle: "You've maintained a design system, so you'd start by auditing it.",
    understood: true,
    hidden: false,
  },
  {
    mission: 'Mentor two junior engineers',
    angle: 'Your lead experience means you can pair and review from day one.',
    understood: false,
    hidden: false,
  },
  {
    mission: 'Run the on-call rotation',
    angle: 'You set up alerts on your last project.',
    understood: false,
    hidden: true,
  },
];

const setup = (
  list = points,
  props: Partial<Parameters<typeof RoadmapTalkingPoints>[0]> = {},
) => {
  const onChange = vi.fn();
  const onAskTali = vi.fn();
  render(
    <RoadmapTalkingPoints
      points={list}
      onChange={onChange}
      onAskTali={onAskTali}
      {...props}
    />,
  );
  return { onChange, onAskTali };
};

const card = (mission: string) =>
  screen.getByRole('heading', { name: mission }).closest('li') as HTMLElement;

describe('RoadmapTalkingPoints', () => {
  it('shows the visible points, their count and the hidden count', () => {
    setup();

    expect(
      screen.getByRole('heading', { name: 'Talking points' }),
    ).toBeInTheDocument();
    expect(
      screen.getByText('2 to bring to your interview · 1 hidden'),
    ).toBeInTheDocument();
    expect(screen.getByText('Own the component library')).toBeInTheDocument();
    expect(
      screen.queryByText('Run the on-call rotation'),
    ).not.toBeInTheDocument();
  });

  it('shows the title only until "See more", then the angle and Tali', () => {
    const { onAskTali } = setup();
    const first = card('Own the component library');

    expect(
      within(first).queryByText(/maintained a design system/i),
    ).not.toBeInTheDocument();
    const more = within(first).getByRole('button', { name: 'See more' });
    expect(more).toHaveAttribute('aria-expanded', 'false');

    fireEvent.click(more);
    expect(
      within(first).getByText(/maintained a design system/i),
    ).toBeInTheDocument();
    expect(
      within(first).getByRole('button', { name: 'See less' }),
    ).toHaveAttribute('aria-expanded', 'true');

    fireEvent.click(
      within(first).getByRole('button', { name: 'Prepare with Tali' }),
    );
    expect(onAskTali).toHaveBeenCalledWith(points[0]);
  });

  it('opens a card on a click anywhere on it, but not on its buttons', () => {
    const { onChange } = setup();
    const second = card('Mentor two junior engineers');

    fireEvent.click(within(second).getByRole('button', { name: 'Got it' }));
    expect(within(second).queryByText(/pair and review/i)).toBeNull();
    expect(onChange).toHaveBeenCalledWith({
      mission: 'Mentor two junior engineers',
      understood: true,
    });

    fireEvent.click(within(second).getByRole('heading'));
    expect(within(second).getByText(/pair and review/i)).toBeInTheDocument();
  });

  it('shows "Got it" as pressed and unticks it', () => {
    const { onChange } = setup();
    const understood = within(card('Own the component library')).getByRole(
      'button',
      { name: 'Got it' },
    );
    expect(understood).toHaveAttribute('aria-pressed', 'true');

    fireEvent.click(understood);
    expect(onChange).toHaveBeenCalledWith({
      mission: 'Own the component library',
      understood: false,
    });
  });

  it('hides a point and moves the focus to "Show hidden"', () => {
    const { onChange } = setup();

    fireEvent.click(
      within(card('Mentor two junior engineers')).getByRole('button', {
        name: 'Hide',
      }),
    );
    expect(onChange).toHaveBeenCalledWith({
      mission: 'Mentor two junior engineers',
      hidden: true,
    });
    expect(
      screen.getByRole('button', { name: /show hidden \(1\)/i }),
    ).toHaveFocus();
  });

  it('lists the hidden points under "Show hidden", with "Show again"', () => {
    const { onChange } = setup();
    const toggle = screen.getByRole('button', { name: 'Show hidden (1)' });

    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(toggle).toHaveTextContent('Collapse hidden (1)');
    const hiddenCard = card('Run the on-call rotation');
    expect(
      within(hiddenCard).queryByRole('button', { name: 'Hide' }),
    ).toBeNull();

    fireEvent.click(
      within(hiddenCard).getByRole('button', { name: 'Show again' }),
    );
    expect(onChange).toHaveBeenCalledWith({
      mission: 'Run the on-call rotation',
      hidden: false,
    });
  });

  it('keeps the section when every point is hidden', () => {
    setup(points.map((point) => ({ ...point, hidden: true })));

    expect(screen.getByText('3 hidden')).toBeInTheDocument();
    expect(screen.getByText('You hid all 3 points.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Show hidden (3)' }));
    expect(screen.getAllByRole('button', { name: 'Show again' })).toHaveLength(
      3,
    );
  });

  it('says when a change could not be saved', () => {
    setup(points, { saveFailed: true });
    expect(screen.getByRole('alert')).toHaveTextContent(
      "Couldn't save that change. Try again.",
    );
  });

  it('renders nothing when there are no points', () => {
    const { container } = render(
      <RoadmapTalkingPoints
        points={[]}
        onChange={vi.fn()}
        onAskTali={vi.fn()}
      />,
    );
    expect(container).toBeEmptyDOMElement();
  });
});
