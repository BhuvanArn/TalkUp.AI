import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { useDateInputDraft } from './useDateInputDraft';

const setup = (saved: string, onChange = vi.fn()) =>
  renderHook(({ value }) => useDateInputDraft(value, 'dmy', onChange), {
    initialProps: { value: saved },
  });

describe('useDateInputDraft', () => {
  it('shows the saved day in the language order, and follows a new one', () => {
    const { result, rerender } = setup('2027-03-10');
    expect(result.current.text).toBe('10/03/2027');

    act(() => result.current.change('01/08/20'));
    expect(result.current.text).toBe('01/08/20');

    // Saved elsewhere, or rolled back after a failed save.
    rerender({ value: '2027-08-01' });
    expect(result.current.text).toBe('01/08/2027');
  });

  it('drops what is being typed when the saved date changes meanwhile', () => {
    const onChange = vi.fn();
    const { result, rerender } = setup('2027-03-10', onChange);
    act(() => result.current.change('01/0'));
    // Saved from another tab, or by Tali.
    rerender({ value: '2027-04-02' });
    expect(result.current.text).toBe('02/04/2027');
    expect(result.current.error).toBeNull();
    expect(onChange).not.toHaveBeenCalled();
  });

  it('reports the day once, when the year has its four digits', () => {
    const onChange = vi.fn();
    const { result } = setup('', onChange);
    for (const text of [
      '0',
      '01',
      '010',
      '0108',
      '01082',
      '010820',
      '0108202',
    ]) {
      act(() => result.current.change(text));
    }
    expect(onChange).not.toHaveBeenCalled();
    act(() => result.current.change('01082027'));
    expect(result.current.text).toBe('01/08/2027');
    expect(onChange).toHaveBeenCalledExactlyOnceWith('2027-08-01');
  });

  it('goes back to the saved date when left half typed, without erasing it', () => {
    const onChange = vi.fn();
    const { result } = setup('2027-03-10', onChange);

    act(() => result.current.change('01/0'));
    act(() => result.current.leave());
    expect(result.current.text).toBe('10/03/2027');
    expect(onChange).not.toHaveBeenCalled();
  });

  it('clears the half-typed text when nothing is saved', () => {
    const { result } = setup('');
    act(() => result.current.change('01/0'));
    act(() => result.current.leave());
    expect(result.current.text).toBe('');
  });

  it('keeps a complete but refused date, with its error, and saves nothing', () => {
    const onChange = vi.fn();
    const { result } = setup('2027-03-10', onChange);

    act(() => result.current.change('01/08/1027'));
    expect(result.current.error).toBe('year');
    act(() => result.current.leave());
    expect(result.current.text).toBe('01/08/1027');

    act(() => result.current.change('31/02/2027'));
    expect(result.current.error).toBe('invalid');
    expect(onChange).not.toHaveBeenCalled();
  });

  it('clears the date only when the field is left empty', () => {
    const onChange = vi.fn();
    const { result } = setup('2027-03-10', onChange);
    act(() => result.current.change(''));
    expect(onChange).not.toHaveBeenCalled();
    act(() => result.current.leave());
    expect(onChange).toHaveBeenCalledExactlyOnceWith('');
  });
});
