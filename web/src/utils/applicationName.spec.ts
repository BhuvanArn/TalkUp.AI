import { describe, expect, it } from 'vitest';

import {
  applicationName,
  applicationSubtitle,
  applicationTitle,
} from './applicationName';

describe('applicationName', () => {
  it('prefers the name the user gave', () => {
    expect(
      applicationName({ customName: 'Qonto · Go', companyName: 'Qonto' }),
    ).toBe('Qonto · Go');
  });

  it('falls back to the company on a missing or blank name', () => {
    expect(applicationName({ customName: null, companyName: 'Qonto' })).toBe(
      'Qonto',
    );
    expect(applicationName({ customName: '  ', companyName: 'Qonto' })).toBe(
      'Qonto',
    );
  });

  it('is null when nothing is known', () => {
    expect(applicationName({ customName: null, companyName: null })).toBeNull();
  });
});

describe('applicationTitle', () => {
  it('prefers the name the user gave, else the offer', () => {
    expect(
      applicationTitle({
        customName: 'Qonto · Go',
        jobTitle: 'Backend engineer',
        companyName: 'Qonto',
      }),
    ).toBe('Qonto · Go');
    expect(
      applicationTitle({
        customName: ' ',
        jobTitle: 'Backend engineer',
        companyName: 'Qonto',
      }),
    ).toBe('Backend engineer at Qonto');
  });
});

describe('applicationSubtitle', () => {
  const offer = { jobTitle: 'Data engineer', companyName: 'Qonto' };

  it('is the job title until the application is renamed', () => {
    expect(applicationSubtitle({ ...offer, customName: null }, 'Role')).toBe(
      'Data engineer',
    );
  });

  it('leads with the company once renamed, so it stays in sight', () => {
    expect(applicationSubtitle({ ...offer, customName: 'Zebra' }, 'Role')).toBe(
      'Qonto · Data engineer',
    );
    expect(
      applicationSubtitle(
        { jobTitle: null, companyName: 'Qonto', customName: 'Zebra' },
        'Role',
      ),
    ).toBe('Qonto · Role');
  });
});
