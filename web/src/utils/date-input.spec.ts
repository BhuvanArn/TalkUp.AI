import { describe, expect, it } from 'vitest';

import { isDateInputHalfTyped } from './date-input';

const input = (value: string, badInput: boolean) =>
  ({ value, validity: { badInput } }) as unknown as HTMLInputElement;

describe('isDateInputHalfTyped', () => {
  it('tells a half-typed date from a cleared one', () => {
    expect(isDateInputHalfTyped(input('', true))).toBe(true);
    expect(isDateInputHalfTyped(input('', false))).toBe(false);
    expect(isDateInputHalfTyped(input('2027-08-01', false))).toBe(false);
  });
});
