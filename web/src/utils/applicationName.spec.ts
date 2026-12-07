import { describe, expect, it } from 'vitest';

import { applicationName } from './applicationName';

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
