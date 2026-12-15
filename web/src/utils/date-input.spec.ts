import { describe, expect, it } from 'vitest';

import {
  dateInputToIso,
  dayOrderFor,
  dayPattern,
  formatDay,
  isoToDateInput,
  maskDay,
  parseDay,
} from './date-input';

describe('date input helpers', () => {
  it('round-trips a picked day through a local-midnight ISO', () => {
    const iso = dateInputToIso('2026-12-15');
    expect(iso).toBe(new Date(2026, 11, 15).toISOString());
    expect(isoToDateInput(iso)).toBe('2026-12-15');
  });

  it('gives an empty value for no date', () => {
    expect(isoToDateInput(null)).toBe('');
    expect(formatDay('', 'dmy')).toBe('');
  });

  it('orders the parts by language', () => {
    expect(dayOrderFor('fr')).toBe('dmy');
    expect(dayOrderFor('en')).toBe('mdy');
    expect(formatDay('2027-01-12', 'dmy')).toBe('12/01/2027');
    expect(formatDay('2027-01-12', 'mdy')).toBe('01/12/2027');
  });
});

describe('dayPattern', () => {
  it('puts each letter where formatDay puts that part', () => {
    const parts = { day: 'DD', month: 'MM', year: 'YYYY' };
    for (const order of ['dmy', 'mdy'] as const) {
      const pattern = dayPattern(order, parts).split('/');
      const shown = formatDay('2027-01-12', order).split('/');
      expect(shown[pattern.indexOf('DD')]).toBe('12');
      expect(shown[pattern.indexOf('MM')]).toBe('01');
      expect(shown[pattern.indexOf('YYYY')]).toBe('2027');
    }
  });
});

describe('maskDay', () => {
  it('places the slashes in digits typed without them', () => {
    expect(maskDay('0')).toBe('0');
    expect(maskDay('010')).toBe('01/0');
    expect(maskDay('01082027')).toBe('01/08/2027');
    expect(maskDay('0108202799')).toBe('01/08/2027');
  });

  it('keeps one-digit parts closed by a slash, padded', () => {
    expect(maskDay('1/')).toBe('01/');
    expect(maskDay('01/8/')).toBe('01/08/');
    expect(maskDay('1/8/2027')).toBe('1/8/2027');
  });

  it('drops anything but digits and slashes', () => {
    expect(maskDay('ab')).toBe('');
    expect(maskDay('12.01.2027')).toBe('12/01/2027');
  });
});

describe('parseDay', () => {
  it('waits for a four-digit year: a year typed digit by digit is no date', () => {
    for (const text of ['01/08/2', '01/08/20', '01/08/202', '01/08']) {
      expect(parseDay(text, 'dmy')).toBeNull();
    }
    expect(parseDay('01/08/2027', 'dmy')).toEqual({ day: '2027-08-01' });
    expect(parseDay('08/01/2027', 'mdy')).toEqual({ day: '2027-08-01' });
    expect(parseDay('1/8/2027', 'dmy')).toEqual({ day: '2027-08-01' });
  });

  it('refuses a year out of bounds and a day that does not exist', () => {
    expect(parseDay('01/08/1027', 'dmy')).toEqual({ error: 'year' });
    expect(parseDay('01/08/2101', 'dmy')).toEqual({ error: 'year' });
    expect(parseDay('31/02/2027', 'dmy')).toEqual({ error: 'invalid' });
    expect(parseDay('13/01/2027', 'mdy')).toEqual({ error: 'invalid' });
    expect(parseDay('00/01/2027', 'dmy')).toEqual({ error: 'invalid' });
  });
});
