import { fireEvent, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { useDismiss } from './useDismiss';

const setup = (isOpen: boolean) => {
  const root = document.createElement('div');
  const inside = document.createElement('button');
  root.appendChild(inside);
  document.body.appendChild(root);
  const onDismiss = vi.fn();
  const view = renderHook(
    ({ open }) => useDismiss({ current: root }, open, onDismiss),
    {
      initialProps: { open: isOpen },
    },
  );
  return { root, inside, onDismiss, view };
};

describe('useDismiss', () => {
  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('calls the latest callback after a rerender', () => {
    const root = document.createElement('div');
    document.body.appendChild(root);
    const first = vi.fn();
    const second = vi.fn();
    const view = renderHook(
      ({ cb }) => useDismiss({ current: root }, true, cb),
      { initialProps: { cb: first } },
    );
    view.rerender({ cb: second });
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledWith('escape');
  });

  it('reports Escape and an outside press while open', () => {
    const { onDismiss } = setup(true);
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onDismiss).toHaveBeenLastCalledWith('escape');
    fireEvent.mouseDown(document.body);
    expect(onDismiss).toHaveBeenLastCalledWith('outside');
  });

  it('ignores a press inside the root and other keys', () => {
    const { inside, onDismiss } = setup(true);
    fireEvent.mouseDown(inside);
    fireEvent.keyDown(document, { key: 'Enter' });
    expect(onDismiss).not.toHaveBeenCalled();
  });

  it('does nothing while closed, and stops listening once closed', () => {
    const { onDismiss, view } = setup(false);
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onDismiss).not.toHaveBeenCalled();
    view.rerender({ open: true });
    view.rerender({ open: false });
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onDismiss).not.toHaveBeenCalled();
  });
});
