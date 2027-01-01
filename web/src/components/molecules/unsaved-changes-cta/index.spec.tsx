import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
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

  it('gives the focus back to the field when it hides', async () => {
    const user = userEvent.setup();
    const page = (isVisible: boolean) => (
      <>
        <input aria-label="Bio" />
        {bar(isVisible)}
      </>
    );
    const { rerender } = render(page(true));
    await user.tab();
    await user.tab();
    await user.tab();
    expect(screen.getByTestId('save-button')).toHaveFocus();
    rerender(page(false));
    expect(screen.getByRole('textbox', { name: 'Bio' })).toHaveFocus();
  });
});
