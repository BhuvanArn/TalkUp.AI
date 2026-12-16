import { describe, expect, it } from 'vitest';

import { changeEventStart } from './event-start';

const form = {
  title: 'Entretien Doctolib',
  description: '',
  color: 'blue' as const,
  startDate: '2027-01-12',
  startTime: '09:00',
  endDate: '2027-01-12',
  endTime: '10:30',
};

describe('changeEventStart', () => {
  it('moves the end with a new start day, keeping the duration', () => {
    expect(changeEventStart(form, 'startDate', '2027-01-15')).toMatchObject({
      startDate: '2027-01-15',
      startTime: '09:00',
      endDate: '2027-01-15',
      endTime: '10:30',
    });
  });

  it('moves the end back when the start moves earlier', () => {
    expect(changeEventStart(form, 'startDate', '2027-01-05')).toMatchObject({
      endDate: '2027-01-05',
      endTime: '10:30',
    });
  });

  it('moves the end with a new start time', () => {
    expect(changeEventStart(form, 'startTime', '14:15')).toMatchObject({
      startTime: '14:15',
      endDate: '2027-01-12',
      endTime: '15:45',
    });
  });

  it('leaves the end alone when the previous end was before the start', () => {
    const broken = { ...form, endTime: '08:00' };
    expect(changeEventStart(broken, 'startDate', '2027-01-15')).toMatchObject({
      startDate: '2027-01-15',
      endDate: '2027-01-12',
      endTime: '08:00',
    });
  });

  it('leaves the end alone when a day is missing', () => {
    const empty = { ...form, endDate: '' };
    expect(changeEventStart(empty, 'startDate', '2027-01-15')).toMatchObject({
      startDate: '2027-01-15',
      endDate: '',
    });
  });
});
