import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { TimeComboBox } from './index';

const setup = (value = '09:00') => {
  const onChange = vi.fn();
  render(<TimeComboBox value={value} onChange={onChange} aria-label="Start" />);
  const input = screen.getByRole('combobox', { name: 'Start' });
  return { input, onChange };
};

const activeOption = (input: HTMLElement) => {
  const id = input.getAttribute('aria-activedescendant');
  return id ? document.getElementById(id) : null;
};

describe('TimeComboBox', () => {
  describe('roles and names', () => {
    it('keeps the scrolling list out of the tab order', () => {
      // Recent Chrome makes a scroll box a tab stop; Tab would then land on
      // the list the blur hides and drop focus to <body>.
      const { input } = setup();
      fireEvent.click(input);
      expect(screen.getByRole('listbox')).toHaveAttribute('tabindex', '-1');
    });

    it('is a collapsed combobox controlling a hidden listbox', () => {
      const { input } = setup();

      expect(input).toHaveAttribute('aria-expanded', 'false');
      expect(input).toHaveAttribute('aria-autocomplete', 'none');
      const listbox = document.getElementById(
        input.getAttribute('aria-controls')!,
      );
      expect(listbox).toHaveAttribute('role', 'listbox');
      expect(listbox).not.toBeVisible();
    });

    it('opens on click and marks the chosen time with aria-selected', () => {
      const { input } = setup('09:00');

      fireEvent.click(input);

      expect(input).toHaveAttribute('aria-expanded', 'true');
      const listbox = screen.getByRole('listbox', { name: 'Start' });
      expect(listbox).toBeVisible();
      expect(screen.getAllByRole('option')).toHaveLength(96);
      expect(screen.getByRole('option', { selected: true })).toHaveTextContent(
        '09:00',
      );
      // Opening with the mouse makes no option active.
      expect(input).not.toHaveAttribute('aria-activedescendant');
    });

    it('names the input from aria-label and forwards id', () => {
      render(
        <TimeComboBox
          id="start-time"
          value="09:00"
          onChange={vi.fn()}
          aria-label="Start time"
        />,
      );

      expect(
        screen.getByRole('combobox', { name: 'Start time' }),
      ).toHaveAttribute('id', 'start-time');
    });

    it('names the input and the list from aria-labelledby', () => {
      render(
        <>
          <span id="end-time-label">End time</span>
          <TimeComboBox
            value="10:00"
            onChange={vi.fn()}
            aria-labelledby="end-time-label"
          />
        </>,
      );

      const input = screen.getByRole('combobox', { name: 'End time' });
      fireEvent.click(input);
      expect(
        screen.getByRole('listbox', { name: 'End time' }),
      ).toBeInTheDocument();
    });
  });

  describe('mouse', () => {
    it('keeps focus in the input on any press in the list', () => {
      const { input } = setup('09:00');
      fireEvent.click(input);

      // false = default prevented, so the input is not blurred (and committed)
      // before the click on an option lands.
      expect(
        fireEvent.mouseDown(screen.getByRole('option', { name: '09:15' })),
      ).toBe(false);
      expect(fireEvent.mouseDown(screen.getByRole('listbox'))).toBe(false);
    });

    it('closes when pressing outside', () => {
      const { input } = setup('09:00');
      fireEvent.click(input);

      fireEvent.mouseDown(document.body);

      expect(input).toHaveAttribute('aria-expanded', 'false');
    });

    it('picks a clicked option and closes', () => {
      const { input, onChange } = setup('09:00');

      fireEvent.click(input);
      fireEvent.click(screen.getByRole('option', { name: '09:15' }));

      expect(onChange).toHaveBeenCalledWith('09:15');
      expect(input).toHaveAttribute('aria-expanded', 'false');
    });
  });

  describe('keyboard', () => {
    it('opens on ArrowDown with the chosen time active', () => {
      const { input } = setup('14:30');

      fireEvent.keyDown(input, { key: 'ArrowDown' });

      expect(input).toHaveAttribute('aria-expanded', 'true');
      expect(activeOption(input)).toHaveTextContent('14:30');
    });

    it('opens on Alt+ArrowDown without an active option', () => {
      const { input } = setup('14:30');

      fireEvent.keyDown(input, { key: 'ArrowDown', altKey: true });

      expect(input).toHaveAttribute('aria-expanded', 'true');
      expect(input).not.toHaveAttribute('aria-activedescendant');
    });

    it('moves with the arrows and picks the active option with Enter', () => {
      const { input, onChange } = setup('14:30');

      fireEvent.keyDown(input, { key: 'ArrowDown' });
      fireEvent.keyDown(input, { key: 'ArrowDown' });
      fireEvent.keyDown(input, { key: 'ArrowDown' });
      fireEvent.keyDown(input, { key: 'ArrowUp' });
      expect(activeOption(input)).toHaveTextContent('14:45');

      fireEvent.keyDown(input, { key: 'Enter' });

      expect(onChange).toHaveBeenCalledWith('14:45');
      expect(input).toHaveValue('14:45');
      expect(input).toHaveAttribute('aria-expanded', 'false');
    });

    it('picks the active option with Alt+ArrowUp', () => {
      const { input, onChange } = setup('14:30');

      fireEvent.keyDown(input, { key: 'ArrowDown' });
      fireEvent.keyDown(input, { key: 'ArrowDown' });
      fireEvent.keyDown(input, { key: 'ArrowUp', altKey: true });

      expect(onChange).toHaveBeenCalledWith('14:45');
      expect(input).toHaveAttribute('aria-expanded', 'false');
    });

    it('ignores Enter while an IME is composing', () => {
      const { input, onChange } = setup('09:00');
      fireEvent.change(input, { target: { value: '1430' } });

      fireEvent.keyDown(input, { key: 'Enter', isComposing: true });

      expect(onChange).not.toHaveBeenCalled();
      expect(input).toHaveAttribute('aria-expanded', 'true');
    });

    it('jumps with Home, End, PageUp and PageDown while open', () => {
      const { input } = setup('14:30');

      fireEvent.keyDown(input, { key: 'ArrowDown' });
      fireEvent.keyDown(input, { key: 'PageDown' });
      expect(activeOption(input)).toHaveTextContent('15:30');
      fireEvent.keyDown(input, { key: 'PageUp' });
      fireEvent.keyDown(input, { key: 'PageUp' });
      expect(activeOption(input)).toHaveTextContent('13:30');
      fireEvent.keyDown(input, { key: 'End' });
      expect(activeOption(input)).toHaveTextContent('23:45');
      fireEvent.keyDown(input, { key: 'Home' });
      expect(activeOption(input)).toHaveTextContent('00:00');
      fireEvent.keyDown(input, { key: 'ArrowUp' });
      expect(activeOption(input)).toHaveTextContent('00:00');
    });

    it('closes on Escape, restores the previous time and keeps the event from the dialog', () => {
      const onDialogKeyDown = vi.fn();
      const onChange = vi.fn();
      render(
        <div onKeyDown={onDialogKeyDown}>
          <TimeComboBox value="09:00" onChange={onChange} aria-label="Start" />
        </div>,
      );
      const input = screen.getByRole('combobox', { name: 'Start' });

      fireEvent.change(input, { target: { value: '1430' } });
      fireEvent.keyDown(input, { key: 'Escape' });

      expect(input).toHaveValue('09:00');
      expect(input).toHaveAttribute('aria-expanded', 'false');
      expect(onChange).not.toHaveBeenCalled();
      expect(onDialogKeyDown).not.toHaveBeenCalled();

      // List closed: the next Escape reaches the dialog.
      fireEvent.keyDown(input, { key: 'Escape' });
      expect(onDialogKeyDown).toHaveBeenCalledTimes(1);
    });

    it('lets Enter through when the list is closed', () => {
      const { input } = setup('09:00');
      const event = new KeyboardEvent('keydown', {
        key: 'Enter',
        bubbles: true,
        cancelable: true,
      });

      input.dispatchEvent(event);

      expect(event.defaultPrevented).toBe(false);
    });

    it('consumes Enter while the list is open so the form is not submitted', () => {
      const { input } = setup('09:00');
      fireEvent.keyDown(input, { key: 'ArrowDown' });
      const event = new KeyboardEvent('keydown', {
        key: 'Enter',
        bubbles: true,
        cancelable: true,
      });

      input.dispatchEvent(event);

      expect(event.defaultPrevented).toBe(true);
    });
  });

  describe('typing', () => {
    it('keeps any typed minute, without rounding to a quarter hour', () => {
      const { input, onChange } = setup('08:00');

      fireEvent.change(input, { target: { value: '14:10' } });
      fireEvent.keyDown(input, { key: 'Enter' });

      expect(onChange).toHaveBeenCalledWith('14:10');
      expect(input).toHaveValue('14:10');
    });

    it('does not make the nearest option active, so Enter keeps the typed time', () => {
      const { input, onChange } = setup('08:00');

      fireEvent.change(input, { target: { value: '1410' } });

      expect(input).toHaveAttribute('aria-expanded', 'true');
      expect(input).not.toHaveAttribute('aria-activedescendant');
      fireEvent.keyDown(input, { key: 'Enter' });
      expect(onChange).toHaveBeenCalledWith('14:10');
    });

    it('starts arrow navigation from the typed time, in the arrow direction', () => {
      const { input } = setup('08:00');

      fireEvent.change(input, { target: { value: '1410' } });
      fireEvent.keyDown(input, { key: 'ArrowDown' });
      expect(activeOption(input)).toHaveTextContent('14:15');

      fireEvent.change(input, { target: { value: '1410' } });
      fireEvent.keyDown(input, { key: 'ArrowUp' });
      expect(activeOption(input)).toHaveTextContent('14:00');
    });

    it('shows a new value from the parent', () => {
      const { rerender } = render(
        <TimeComboBox value="09:00" onChange={vi.fn()} aria-label="End" />,
      );
      rerender(
        <TimeComboBox value="10:30" onChange={vi.fn()} aria-label="End" />,
      );
      expect(screen.getByRole('combobox', { name: 'End' })).toHaveValue(
        '10:30',
      );
    });

    it.each([
      ['930', '09:30'],
      ['9', '09:00'],
      ['1430', '14:30'],
      ['14h05', '14:05'],
      ['14:', '14:00'],
      ['2599', '23:59'],
      ['14:30:00', '14:30'],
      ['14:30:', '14:30'],
    ])('reads "%s" as %s when leaving the field', (typed, expected) => {
      const { input, onChange } = setup('08:00');

      fireEvent.change(input, { target: { value: typed } });
      fireEvent.blur(input);

      expect(onChange).toHaveBeenCalledWith(expected);
      expect(input).toHaveValue(expected);
    });

    it('reverts unreadable input to the previous time', () => {
      const { input, onChange } = setup('08:00');

      fireEvent.change(input, { target: { value: ':' } });
      fireEvent.blur(input);

      expect(onChange).not.toHaveBeenCalled();
      expect(input).toHaveValue('08:00');
    });

    it('does not report an unchanged time', () => {
      const { input, onChange } = setup('08:00');

      fireEvent.change(input, { target: { value: '8' } });
      fireEvent.blur(input);

      expect(onChange).not.toHaveBeenCalled();
    });

    it('marks a typed time between quarters as chosen nowhere in the list', () => {
      const onChange = vi.fn();
      render(
        <TimeComboBox value="14:10" onChange={onChange} aria-label="Start" />,
      );
      fireEvent.click(screen.getByRole('combobox'));

      expect(
        screen.queryByRole('option', { selected: true }),
      ).not.toBeInTheDocument();
    });
  });

  it('names the input from aria-label and forwards id', () => {
    render(
      <TimeComboBox
        id="start-time"
        value="09:00"
        onChange={vi.fn()}
        aria-label="Start time"
      />,
    );

    const input = screen.getByRole('textbox', { name: 'Start time' });
    expect(input).toHaveAttribute('id', 'start-time');
    expect(input).toHaveAttribute('aria-label', 'Start time');
  });

  it('names the input from aria-labelledby', () => {
    render(
      <>
        <span id="end-time-label">End time</span>
        <TimeComboBox
          value="10:00"
          onChange={vi.fn()}
          aria-labelledby="end-time-label"
        />
      </>,
    );

    expect(screen.getByRole('textbox', { name: 'End time' })).toHaveAttribute(
      'aria-labelledby',
      'end-time-label',
    );
  });
});
