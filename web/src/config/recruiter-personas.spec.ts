import { afterEach, describe, expect, it } from 'vitest';

import {
  DEFAULT_PERSONA_ID,
  clearStoredPersonaId,
  getRecruiterPersona,
  readStoredPersonaId,
  storePersonaId,
} from './recruiter-personas';

describe('recruiter personas', () => {
  afterEach(() => {
    clearStoredPersonaId();
  });

  it('falls back to Sophie for an unknown id', () => {
    expect(getRecruiterPersona('not-a-persona').id).toBe(DEFAULT_PERSONA_ID);
    expect(getRecruiterPersona(null).name).toBe('Sophie Martin');
  });

  it('resolves Louis', () => {
    expect(getRecruiterPersona('louis-moreau').name).toBe('Louis Moreau');
  });

  it('round-trips the choice in sessionStorage and ignores garbage', () => {
    expect(readStoredPersonaId()).toBeNull();
    storePersonaId('marc-bernard');
    expect(readStoredPersonaId()).toBe('marc-bernard');
    window.sessionStorage.setItem('talkup.recruiter.personaId', 'nope');
    expect(readStoredPersonaId()).toBeNull();
  });
});
