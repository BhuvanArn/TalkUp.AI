import { fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { TaliComposer } from './TaliComposer';

const Controlled = ({
  onSend,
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
      // Sending empties the field, as the panel does.
      onSend={() => {
        onSend?.();
        setValue('');
      }}
      isLoading={isLoading}
    />
  );
};

const field = () => screen.getByRole('textbox', { name: 'Chat message input' });
const send = () => screen.getByRole('button', { name: 'Send message' });
// The hidden copy the height is measured on.
const mirror = () =>
  document.querySelector('textarea[aria-hidden="true"]') as HTMLTextAreaElement;
// jsdom has no layout: give the copy the content height a browser would.
const contentHeight = (px: number) =>
  Object.defineProperty(mirror(), 'scrollHeight', {
    configurable: true,
    value: px,
  });

const touchScreen = () =>
  vi.spyOn(window, 'matchMedia').mockImplementation(
    (query: string) =>
      ({
        matches: query === '(pointer: coarse)',
        media: query,
        addEventListener: () => {},
        removeEventListener: () => {},
      }) as unknown as MediaQueryList,
  );

describe('TaliComposer', () => {
  it('is a two-line field named for screen readers, with its placeholder', () => {
    render(<Controlled />);
    expect(field().tagName).toBe('TEXTAREA');
    expect(field()).toHaveAttribute('rows', '2');
    expect(field()).toHaveAttribute('name', 'message');
    expect(field()).toHaveAttribute('placeholder', 'Ask Tali a question…');
    expect(field()).toHaveAttribute('enterkeyhint', 'send');
  });

  it('keeps its measuring copy out of reach', () => {
    render(<Controlled />);
    expect(mirror()).toBeDisabled();
    expect(mirror()).toHaveAttribute('tabindex', '-1');
    expect(screen.getAllByRole('textbox')).toHaveLength(1);
  });

  it('blocks sending while the field is empty or blank', () => {
    render(<Controlled initial="   " />);
    expect(send()).toBeDisabled();
  });

  it('sends on Enter and on the button', () => {
    const onSend = vi.fn();
    render(<Controlled onSend={onSend} initial="Hello" />);
    fireEvent.keyDown(field(), { key: 'Enter' });
    fireEvent.change(field(), { target: { value: 'Again' } });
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
    // Safari has ended the composition by then: only keyCode 229 tells.
    fireEvent.keyDown(field(), { key: 'Enter', keyCode: 229 });
    expect(onSend).not.toHaveBeenCalled();
  });

  // Touch keyboards have no Shift+Enter: Enter starts a new line there, and
  // the button sends.
  it('keeps Enter for a new line on a touch screen', () => {
    const matchMedia = touchScreen();
    try {
      const onSend = vi.fn();
      render(<Controlled onSend={onSend} initial="Hello" />);
      expect(field()).toHaveAttribute('enterkeyhint', 'enter');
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

  // Sending disables the button: focus would fall to the page, and on a
  // phone the keyboard would close.
  it('keeps the focus in the field when the button sends', () => {
    render(<Controlled initial="Hello" />);
    const press = fireEvent.mouseDown(send());
    expect(press).toBe(false); // default prevented: the field keeps focus
    send().focus();
    fireEvent.click(send());
    expect(field()).toHaveFocus();
  });

  it('a click anywhere in the card goes to the field', () => {
    render(<Controlled />);
    const card = field().closest('.rounded-card') as HTMLElement;
    fireEvent.click(card);
    expect(field()).toHaveFocus();
    field().blur();
    // The row of the send button, beside the button.
    fireEvent.click(send().parentElement as HTMLElement);
    expect(field()).toHaveFocus();
  });

  it('grows with the text up to eight lines, then scrolls', () => {
    render(<Controlled />);
    contentHeight(105);
    fireEvent.change(field(), { target: { value: 'a\nb\nc\nd\ne' } });
    expect(field().style.height).toBe('105px');
    expect(field().style.overflowY).toBe('hidden');

    contentHeight(400);
    fireEvent.change(field(), { target: { value: 'a\nb\nc\nd\ne\nf' } });
    expect(field().style.height).toBe('168px');
    expect(field().style.overflowY).toBe('auto');
  });

  it('goes back to two lines once sent', () => {
    render(<Controlled initial="Hello" />);
    contentHeight(400);
    fireEvent.change(field(), { target: { value: 'a\nb\nc\nd\ne\nf' } });
    contentHeight(0);
    fireEvent.click(send());
    expect(field()).toHaveValue('');
    expect(field().style.height).toBe('42px');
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

  it('turns Send into Stop while Tali answers, and keeps the field usable', () => {
    const onStop = vi.fn();
    const onSend = vi.fn();
    render(
      <TaliComposer
        value="Next question"
        onChange={() => {}}
        onSend={onSend}
        isLoading
        onStop={onStop}
      />,
    );
    expect(
      screen.queryByRole('button', { name: 'Send message' }),
    ).not.toBeInTheDocument();
    const stop = screen.getByRole('button', { name: 'Stop the answer' });
    expect(stop).toBeEnabled();
    expect(field()).toBeEnabled();

    fireEvent.click(stop);
    expect(onStop).toHaveBeenCalledTimes(1);
    // Enter does not send while Tali answers.
    fireEvent.keyDown(field(), { key: 'Enter' });
    expect(onSend).not.toHaveBeenCalled();
  });
});
