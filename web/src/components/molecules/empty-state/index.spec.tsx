import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { EmptyState } from './index';

describe('EmptyState', () => {
  it('titles itself with a level 2 heading and runs its button', () => {
    const onAction = vi.fn();
    render(
      <EmptyState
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

  it('takes a heading level and an action of its own', () => {
    render(
      <EmptyState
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
