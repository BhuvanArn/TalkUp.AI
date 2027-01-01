import type { PanelTab } from '@/config/panel-tabs';
import { fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';

import SimulationSidePanel from './index';

function Panel() {
  const [tab, setTab] = useState<PanelTab | null>('transcript');
  return (
    <SimulationSidePanel
      id="panel"
      tab={tab}
      onTabChange={setTab}
      onClose={vi.fn()}
      content={{
        transcript: 'What was said',
        notes: 'My notes',
        cheatSheet: 'My prep',
        analysis: 'My speech',
      }}
    />
  );
}

describe('SimulationSidePanel', () => {
  it('goes through the four tabs with the arrow keys, both ways', () => {
    render(<Panel />);
    const press = (key: string) =>
      fireEvent.keyDown(document.activeElement!, { key });
    screen.getByRole('tab', { name: 'Transcript' }).focus();

    for (const [name, content] of [
      ['Notes', 'My notes'],
      ['Prep', 'My prep'],
      ['Analysis', 'My speech'],
      ['Transcript', 'What was said'],
    ]) {
      press('ArrowRight');
      expect(screen.getByRole('tab', { name })).toHaveFocus();
      expect(screen.getByRole('tabpanel', { name })).toHaveTextContent(content);
    }
    press('ArrowLeft');
    expect(screen.getByRole('tab', { name: 'Analysis' })).toHaveFocus();
  });
});
