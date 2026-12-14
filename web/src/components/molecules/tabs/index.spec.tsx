import { fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';

import { Tabs } from './index';

const TABS = [
  { key: 'a', label: 'First' },
  { key: 'b', label: 'Second' },
  { key: 'c', label: 'Third' },
] as const;

function Harness() {
  const [active, setActive] = useState<'a' | 'b' | 'c'>('a');
  return (
    <Tabs
      idPrefix="demo"
      label="Demo"
      tabs={TABS}
      activeKey={active}
      onChange={setActive}
    />
  );
}

const tab = (name: string) => screen.getByRole('tab', { name });

describe('Tabs', () => {
  it('wires each tab to its panel and keeps only the active one tabbable', () => {
    render(<Harness />);

    expect(screen.getByRole('tablist', { name: 'Demo' })).toBeInTheDocument();
    expect(tab('First')).toHaveAttribute('id', 'demo-tab-a');
    expect(tab('First')).toHaveAttribute('aria-controls', 'demo-panel-a');
    expect(tab('First')).toHaveAttribute('tabindex', '0');
    expect(tab('Second')).toHaveAttribute('tabindex', '-1');

    fireEvent.click(tab('Second'));
    expect(tab('Second')).toHaveAttribute('aria-selected', 'true');
    expect(tab('First')).toHaveAttribute('aria-selected', 'false');
  });

  it('moves with arrows, Home and End, wrapping around', () => {
    render(<Harness />);

    fireEvent.keyDown(tab('First'), { key: 'ArrowLeft' });
    expect(tab('Third')).toHaveFocus();
    fireEvent.keyDown(tab('Third'), { key: 'ArrowRight' });
    expect(tab('First')).toHaveFocus();
    fireEvent.keyDown(tab('First'), { key: 'End' });
    expect(tab('Third')).toHaveAttribute('aria-selected', 'true');
    fireEvent.keyDown(tab('Third'), { key: 'Home' });
    expect(tab('First')).toHaveAttribute('aria-selected', 'true');
    fireEvent.keyDown(tab('First'), { key: 'a' });
    expect(tab('First')).toHaveAttribute('aria-selected', 'true');
  });
});
