import { describe, expect, it } from 'vitest';

import {
  dateInputToIso,
  isCompleteDateInput,
  isDateInputHalfTyped,
  isoToDateInput,
} from './date-input';

const input = (value: string, badInput: boolean) =>
  ({ value, validity: { badInput } }) as unknown as HTMLInputElement;

describe('isDateInputHalfTyped', () => {
  it('tells a half-typed date from a cleared one', () => {
    expect(isDateInputHalfTyped(input('', true))).toBe(true);
    expect(isDateInputHalfTyped(input('', false))).toBe(false);
    expect(isDateInputHalfTyped(input('2027-08-01', false))).toBe(false);
  });
});

describe('date input helpers', () => {
  it('round-trips a picked day through a local-midnight ISO', () => {
    const iso = dateInputToIso('2026-12-15');
    expect(iso).toBe(new Date(2026, 11, 15).toISOString());
    expect(isoToDateInput(iso)).toBe('2026-12-15');
  });

  it('gives an empty input value for no date', () => {
    expect(isoToDateInput(null)).toBe('');
  });

  it('tells a full day from a year still being typed', () => {
    expect(isCompleteDateInput('2026-12-15')).toBe(true);
    expect(isCompleteDateInput('0202-12-15')).toBe(false);
    expect(isCompleteDateInput('')).toBe(false);
  });
});
