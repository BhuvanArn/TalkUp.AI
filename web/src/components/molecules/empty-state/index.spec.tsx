import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { EmptyState } from './index';

describe('EmptyState', () => {
  it('titles itself with a level 2 heading and runs its button', () => {
    const onAction = vi.fn();
    render(
      <EmptyState
        illustration="note"
        title="No notes"
        description="Write one."
        actionLabel="New note"
        onAction={onAction}
      />,
    );

    expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent(
      'No notes',
    );
    fireEvent.click(screen.getByRole('button', { name: 'New note' }));
    expect(onAction).toHaveBeenCalled();
  });

  it('outlines a button that only changes the view', () => {
    const props = {
      title: 'No notes',
      description: 'None here.',
      actionLabel: 'Go',
      onAction: vi.fn(),
    };
    const { rerender } = render(<EmptyState illustration="note" {...props} />);
    const button = () => screen.getByRole('button', { name: 'Go' });
    expect(button()).toHaveClass('bg-accent');
    expect(button().querySelector('svg')).toBeInTheDocument();

    rerender(
      <EmptyState
        illustration="note-search"
        actionCreates={false}
        {...props}
      />,
    );
    expect(button()).not.toHaveClass('bg-accent');
    expect(button().querySelector('svg')).not.toBeInTheDocument();
  });

  it('takes a heading level and an action of its own', () => {
    render(
      <EmptyState
        illustration="micro"
        headingLevel={1}
        title="No simulation"
        description="Run one."
        action={<a href="/go">Start</a>}
      />,
    );

    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
      'No simulation',
    );
    expect(screen.getByRole('link', { name: 'Start' })).toHaveAttribute(
      'href',
      '/go',
    );
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });
});
