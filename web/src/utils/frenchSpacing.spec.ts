import { describe, expect, it } from 'vitest';

import { frenchSpacing } from './frenchSpacing';

describe('frenchSpacing', () => {
  it('ties the French marks to their word', () => {
    expect(frenchSpacing('Pourquoi « SQL » ? Dites : 45 % !')).toBe(
      'Pourquoi «\u00a0SQL\u00a0»\u00a0? Dites\u00a0: 45\u00a0%\u00a0!',
    );
  });

  it('leaves English as it is', () => {
    expect(frenchSpacing('Why SQL? Say: everything!')).toBe(
      'Why SQL? Say: everything!',
    );
  });
});
