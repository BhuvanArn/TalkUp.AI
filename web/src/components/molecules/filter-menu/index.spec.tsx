import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { FilterMenu } from './index';

const options = [
  { value: 'sent', label: 'Sent', count: 6 },
  { value: 'interview', label: 'Interview', count: 3 },
];

const Controlled = ({
  multiple = true,
  onChange = () => {},
}: {
  multiple?: boolean;
  onChange?: (next: string[]) => void;
}) => {
  const [selected, setSelected] = useState<string[]>([]);
  return (
    <FilterMenu
      label="Status"
      options={options}
      selected={selected}
      multiple={multiple}
      onChange={(next) => {
        setSelected(next);
        onChange(next);
      }}
      clearLabel="Clear"
      selectedSummary={`Status · ${selected.length}`}
    />
  );
};

describe('FilterMenu', () => {
  it('opens a group of checkboxes with their counts', async () => {
    const user = userEvent.setup();
    render(<Controlled />);
    const trigger = screen.getByRole('button', { name: 'Status' });
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
    expect(trigger).not.toHaveAttribute('aria-controls');

    await user.click(trigger);
    const group = screen.getByRole('group', { name: 'Status' });
    expect(trigger).toHaveAttribute('aria-controls', group.id);
    expect(screen.getByRole('checkbox', { name: /Sent/ })).toBeInTheDocument();
    expect(group).toHaveTextContent('6');
  });

  it('adds and removes values, sums them up on the trigger, and clears', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Controlled onChange={onChange} />);
    await user.click(screen.getByRole('button', { name: 'Status' }));

    await user.click(screen.getByRole('checkbox', { name: /Sent/ }));
    await user.click(screen.getByRole('checkbox', { name: /Interview/ }));
    expect(onChange).toHaveBeenLastCalledWith(['sent', 'interview']);
    expect(
      screen.getByRole('button', { name: 'Status · 2' }),
    ).toBeInTheDocument();

    await user.click(screen.getByRole('checkbox', { name: /Sent/ }));
    expect(onChange).toHaveBeenLastCalledWith(['interview']);

    await user.click(screen.getByRole('button', { name: 'Clear' }));
    expect(onChange).toHaveBeenLastCalledWith([]);
    expect(screen.queryByRole('button', { name: 'Clear' })).toBeNull();
  });

  it('keeps one value at most with radios', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Controlled multiple={false} onChange={onChange} />);
    await user.click(screen.getByRole('button', { name: 'Status' }));
    await user.click(screen.getByRole('radio', { name: /Sent/ }));
    await user.click(screen.getByRole('radio', { name: /Interview/ }));
    expect(onChange).toHaveBeenLastCalledWith(['interview']);
    expect(screen.getByRole('radio', { name: /Sent/ })).not.toBeChecked();
  });

  it('closes on Escape and gives focus back to the trigger', async () => {
    const user = userEvent.setup();
    render(<Controlled />);
    await user.click(screen.getByRole('button', { name: 'Status' }));
    await user.click(screen.getByRole('checkbox', { name: /Sent/ }));
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('group')).toBeNull();
    expect(screen.getByRole('button', { name: 'Status · 1' })).toHaveFocus();
  });
});
