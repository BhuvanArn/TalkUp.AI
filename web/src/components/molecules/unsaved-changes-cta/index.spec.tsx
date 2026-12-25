import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { UnsavedChangesCta } from './index';

const bar = (isVisible: boolean) => (
  <UnsavedChangesCta
    isVisible={isVisible}
    isSaved={false}
    onSave={vi.fn()}
    onReset={vi.fn()}
  />
);

describe('UnsavedChangesCta', () => {
  it('leaves the tab order while it is invisible', () => {
    const { rerender } = render(bar(false));
    const dock = screen.getByTestId('floating-save-menu').parentElement;
    expect(dock).toHaveAttribute('inert');
    rerender(bar(true));
    expect(dock).not.toHaveAttribute('inert');
  });
});
