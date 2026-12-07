import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { SwitchButton } from './index';

describe('SwitchButton', () => {
  it('marks the active option as pressed and reports the other one', async () => {
    const user = userEvent.setup();
    const onSwitch = vi.fn();
    render(
      <SwitchButton
        leftLabel="Board"
        rightLabel="Table"
        activeView="left"
        onSwitch={onSwitch}
        label="View"
      />,
    );
    expect(screen.getByRole('group', { name: 'View' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Board' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await user.click(screen.getByRole('button', { name: 'Table' }));
    expect(onSwitch).toHaveBeenCalledWith('right');
  });

  it('switches on its own when uncontrolled', async () => {
    const user = userEvent.setup();
    render(
      <SwitchButton leftLabel="List" rightLabel="Grid" onSwitch={vi.fn()} />,
    );
    expect(screen.queryByRole('group')).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Grid' }));
    expect(screen.getByRole('button', { name: 'Grid' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });
});
