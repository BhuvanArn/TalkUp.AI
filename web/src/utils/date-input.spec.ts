import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import {
  dateInputToIso,
  dayOrderFor,
  dayPattern,
  daysUntil,
  formatDay,
  isDayAhead,
  isoToDateInput,
  maskDay,
  parseDay,
  toTyped,
} from './date-input';

describe('date input helpers', () => {
  it('round-trips a picked day through a local-noon ISO', () => {
    const iso = dateInputToIso('2026-12-15');
    expect(iso).toBe(new Date(2026, 11, 15, 12).toISOString());
    expect(isoToDateInput(iso)).toBe('2026-12-15');
  });

  it('stores noon, as Tali does, and still shows the same day', () => {
    const iso = dateInputToIso('2027-01-12');
    expect(new Date(iso).getHours()).toBe(12);
    expect(new Date(iso).getMinutes()).toBe(0);
    expect(isoToDateInput(iso)).toBe('2027-01-12');
  });

  // Run in zones with a DST change, west and east of UTC: CI runs in UTC,
  // which has none, and midnight showed the day before only west of it.
  describe.each(['America/Los_Angeles', 'Europe/Paris', 'Pacific/Auckland'])(
    'in %s',
    (zone) => {
      const original = process.env.TZ;
      beforeAll(() => {
        process.env.TZ = zone;
      });
      afterAll(() => {
        process.env.TZ = original;
      });

      it('keeps the day picked, around DST changes too', () => {
        expect(new Intl.DateTimeFormat().resolvedOptions().timeZone).toBe(zone);
        for (const day of [
          '2027-01-12',
          '2027-03-14',
          '2027-03-28',
          '2027-04-04',
          '2027-10-31',
          '2027-11-07',
        ]) {
          expect(isoToDateInput(dateInputToIso(day))).toBe(day);
          expect(new Date(dateInputToIso(day)).getHours()).toBe(12);
        }
      });
    },
  );

  it('still shows the day of an interview stored at midnight before', () => {
    expect(isoToDateInput(new Date(2026, 11, 15).toISOString())).toBe(
      '2026-12-15',
    );
  });

  it('keeps a day ahead until it is over, whatever hour it is stored at', () => {
    const day = dateInputToIso('2026-12-16');
    const noon = new Date(2026, 11, 16, 12).toISOString();
    const evening = new Date(2026, 11, 16, 23, 30);
    expect(isDayAhead(day, evening)).toBe(true);
    expect(isDayAhead(noon, evening)).toBe(true);
    expect(isDayAhead(day, new Date(2026, 11, 17, 0, 1))).toBe(false);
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

describe('in a time zone west of UTC', () => {
  const zone = process.env.TZ;
  beforeAll(() => {
    process.env.TZ = 'America/Los_Angeles';
  });
  afterAll(() => {
    process.env.TZ = zone;
  });

  it('keeps the calendar day through the stored ISO', () => {
    // UTC midnight would print as the 14th here.
    expect(new Date(2026, 11, 15).getTimezoneOffset()).toBeGreaterThan(0);
    const iso = dateInputToIso('2026-12-15');
    expect(isoToDateInput(iso)).toBe('2026-12-15');
    expect(isoToDateInput(dateInputToIso('2027-03-14'))).toBe('2027-03-14');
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

  it('knows leap days and takes both bounds', () => {
    expect(parseDay('29/02/2028', 'dmy')).toEqual({ day: '2028-02-29' });
    expect(parseDay('29/02/2027', 'dmy')).toEqual({ error: 'invalid' });
    expect(parseDay('29/02/2100', 'dmy')).toEqual({ error: 'invalid' });
    expect(parseDay('01/01/1900', 'dmy')).toEqual({ day: '1900-01-01' });
    expect(parseDay('12/31/2100', 'mdy')).toEqual({ day: '2100-12-31' });
  });

  it('waits while a part deleted in the middle is retyped', () => {
    expect(maskDay('01//2027')).toBe('01//2027');
    expect(parseDay('01//2027', 'dmy')).toBeNull();
  });
});

describe('toTyped', () => {
  it('reads a date written year first, as pasted from elsewhere', () => {
    expect(toTyped('2027-08-01', 'dmy')).toBe('01/08/2027');
    expect(toTyped('2027/08/01', 'mdy')).toBe('08/01/2027');
    expect(toTyped(' 2027-8-1 ', 'dmy')).toBe('01/08/2027');
  });

  it('cleans spaces and other separators', () => {
    expect(toTyped('01 / 08 / 2027', 'dmy')).toBe('01/08/2027');
    expect(toTyped('0108', 'dmy')).toBe('01/08');
  });
});

describe('daysUntil', () => {
  const evening = new Date(2026, 11, 23, 23, 59);

  it.each([
    ['2026-12-23', 0],
    ['2026-12-24', 1],
    ['2026-12-31', 8],
    ['2026-12-22', -1],
  ])('counts calendar days to %s, whatever the hour', (day, days) => {
    expect(daysUntil(dateInputToIso(day), evening)).toBe(days);
  });

  it('has no answer without a readable date', () => {
    expect(daysUntil(null, evening)).toBeNull();
    expect(daysUntil('nope', evening)).toBeNull();
  });
});
