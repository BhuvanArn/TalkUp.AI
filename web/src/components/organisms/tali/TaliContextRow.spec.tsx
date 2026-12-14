import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { TaliContextRow } from './TaliContextRow';

describe('TaliContextRow', () => {
  it('shows nothing when Tali reads nothing', () => {
    const { container } = render(
      <TaliContextRow onRemoveApplication={vi.fn()} />,
    );
    expect(container).toBeEmptyDOMElement();
  });

  it('lists the application under "Tali reads", removable', () => {
    const onRemove = vi.fn();
    render(
      <TaliContextRow
        application={{ companyName: 'Qonto' }}
        onRemoveApplication={onRemove}
      />,
    );
    const list = screen.getByRole('list', { name: 'Tali reads' });
    expect(list).toHaveTextContent('Application · Qonto');
    fireEvent.click(screen.getByRole('button', { name: /Qonto/ }));
    expect(onRemove).toHaveBeenCalledTimes(1);
  });
});
