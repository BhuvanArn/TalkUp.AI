import { fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { TaliComposer } from './TaliComposer';

const Controlled = ({
  onSend = vi.fn(),
  isLoading = false,
  initial = '',
}: {
  onSend?: () => void;
  isLoading?: boolean;
  initial?: string;
}) => {
  const [value, setValue] = useState(initial);
  return (
    <TaliComposer
      value={value}
      onChange={setValue}
      onSend={onSend}
      isLoading={isLoading}
    />
  );
};

const field = () => screen.getByRole('textbox', { name: 'Chat message input' });
const send = () => screen.getByRole('button', { name: 'Send message' });

describe('TaliComposer', () => {
  it('is a two-line field named for screen readers, with its placeholder', () => {
    render(<Controlled />);
    expect(field().tagName).toBe('TEXTAREA');
    expect(field()).toHaveAttribute('rows', '2');
    expect(field()).toHaveAttribute('name', 'message');
    expect(field()).toHaveAttribute('placeholder', 'Ask Tali a question…');
  });

  it('blocks sending while the field is empty or blank', () => {
    render(<Controlled initial="   " />);
    expect(send()).toBeDisabled();
  });

  it('sends on Enter and on the button', () => {
    const onSend = vi.fn();
    render(<Controlled onSend={onSend} initial="Hello" />);
    fireEvent.keyDown(field(), { key: 'Enter' });
    fireEvent.click(send());
    expect(onSend).toHaveBeenCalledTimes(2);
  });

  it('keeps Shift+Enter for a new line', () => {
    const onSend = vi.fn();
    render(<Controlled onSend={onSend} initial="Hello" />);
    fireEvent.keyDown(field(), { key: 'Enter', shiftKey: true });
    expect(onSend).not.toHaveBeenCalled();
  });

  it('does not send on the Enter that confirms an input-method word', () => {
    const onSend = vi.fn();
    render(<Controlled onSend={onSend} initial="こんにちは" />);
    fireEvent.keyDown(field(), { key: 'Enter', isComposing: true });
    expect(onSend).not.toHaveBeenCalled();
  });

  // Touch keyboards have no Shift+Enter: Enter starts a new line there, and
  // the button sends.
  it('keeps Enter for a new line on a touch screen', () => {
    const matchMedia = vi.spyOn(window, 'matchMedia').mockImplementation(
      (query: string) =>
        ({
          matches: query === '(pointer: coarse)',
          media: query,
          addEventListener: () => {},
          removeEventListener: () => {},
        }) as unknown as MediaQueryList,
    );
    try {
      const onSend = vi.fn();
      render(<Controlled onSend={onSend} initial="Hello" />);
      fireEvent.keyDown(field(), { key: 'Enter' });
      expect(onSend).not.toHaveBeenCalled();
      fireEvent.click(send());
      expect(onSend).toHaveBeenCalledTimes(1);
    } finally {
      matchMedia.mockRestore();
    }
  });

  it('blocks sending while Tali answers, but keeps the field usable', () => {
    const onSend = vi.fn();
    render(<Controlled onSend={onSend} initial="Hello" isLoading />);
    expect(send()).toBeDisabled();
    expect(field()).toBeEnabled();
    fireEvent.keyDown(field(), { key: 'Enter' });
    expect(onSend).not.toHaveBeenCalled();
  });

  it('a click on the card goes to the field', () => {
    render(<Controlled />);
    const card = field().parentElement as HTMLElement;
    fireEvent.click(card);
    expect(field()).toHaveFocus();
  });

  it('grows with the text up to eight lines', () => {
    render(<Controlled />);
    // jsdom has no layout: fake the content height.
    Object.defineProperty(field(), 'scrollHeight', {
      configurable: true,
      value: 400,
    });
    fireEvent.change(field(), { target: { value: 'a\nb\nc' } });
    expect(field().style.height).toBe('168px');
  });

  it('forwards its ref to the textarea', () => {
    const ref = { current: null as HTMLTextAreaElement | null };
    render(
      <TaliComposer
        value=""
        onChange={vi.fn()}
        onSend={vi.fn()}
        inputRef={ref}
      />,
    );
    expect(ref.current).toBe(field());
  });
});
