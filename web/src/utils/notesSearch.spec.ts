import { describe, expect, it } from 'vitest';

import { validateNotesSearch } from './notesSearch';

describe('validateNotesSearch (#377)', () => {
  it('keeps the application and the kind', () => {
    expect(
      validateNotesSearch({ applicationId: 'a1', kind: 'simulation' }),
    ).toEqual({ applicationId: 'a1', kind: 'simulation' });
  });

  it('forgets what it does not know', () => {
    expect(validateNotesSearch({ applicationId: 3, kind: 'all' })).toEqual({
      applicationId: undefined,
      kind: undefined,
    });
  });
});
