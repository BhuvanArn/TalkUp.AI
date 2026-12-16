import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { TaliContextRow } from './TaliContextRow';

describe('TaliContextRow', () => {
  it('shows nothing when Tali reads nothing', () => {
    const { container } = render(
      <TaliContextRow chips={[]} onRemove={vi.fn()} />,
    );
    expect(container).toBeEmptyDOMElement();
  });

  it('lists each element under "Tali reads", each removable', () => {
    const onRemove = vi.fn();
    render(
      <TaliContextRow
        chips={[
          {
            key: 'application:a1',
            icon: 'applications',
            label: 'Application · Qonto',
            removeLabel: 'Stop using the Qonto application',
          },
          {
            key: 'cv:',
            icon: 'cv',
            label: 'My CV',
            removeLabel: 'Stop using my CV',
          },
        ]}
        onRemove={onRemove}
      />,
    );
    const list = screen.getByRole('list', { name: 'Tali reads' });
    expect(list).toHaveTextContent('Application · Qonto');
    expect(list).toHaveTextContent('My CV');
    fireEvent.click(screen.getByRole('button', { name: 'Stop using my CV' }));
    expect(onRemove).toHaveBeenCalledWith('cv:');
  });
});
