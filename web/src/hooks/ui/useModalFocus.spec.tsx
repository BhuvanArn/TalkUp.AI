import { fireEvent, render, screen } from '@testing-library/react';
import { useRef, useState } from 'react';
import { describe, expect, it } from 'vitest';

import { useModalFocus } from './useModalFocus';

function Modal({ onClose }: { onClose: () => void }) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  useModalFocus(dialogRef, closeRef, onClose);
  return (
    <div ref={dialogRef}>
      <a href="/first">First</a>
      <button ref={closeRef}>Close</button>
      <button disabled>Off</button>
      <input aria-label="Last" />
    </div>
  );
}

function Page() {
  const [isOpen, setIsOpen] = useState(false);
  return (
    <>
      <button onClick={() => setIsOpen(true)}>Open</button>
      {isOpen ? <Modal onClose={() => setIsOpen(false)} /> : null}
    </>
  );
}

const tab = (shiftKey = false) =>
  fireEvent.keyDown(document, { key: 'Tab', shiftKey });

describe('useModalFocus', () => {
  it('keeps Tab inside, and gives the focus back on Escape', () => {
    render(<Page />);
    const opener = screen.getByRole('button', { name: 'Open' });
    opener.focus();
    fireEvent.click(opener);
    expect(screen.getByRole('button', { name: 'Close' })).toHaveFocus();

    const first = screen.getByRole('link', { name: 'First' });
    const last = screen.getByRole('textbox', { name: 'Last' });
    last.focus();
    tab();
    expect(first).toHaveFocus();
    tab(true);
    expect(last).toHaveFocus();

    // A button that was pressed, then removed, leaves the focus outside.
    last.blur();
    tab();
    expect(first).toHaveFocus();

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(opener).toHaveFocus();
  });
});
