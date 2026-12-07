import { describe, expect, it } from 'vitest';

import { normalizeText } from './normalizeText';

describe('normalizeText', () => {
  it('drops case and accents', () => {
    expect(normalizeText('Développeuse École')).toBe('developpeuse ecole');
  });
});
