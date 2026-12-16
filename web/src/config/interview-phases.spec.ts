import { describe, expect, it } from 'vitest';

import { isInterviewPhase, latestPhase } from './interview-phases';

describe('latestPhase', () => {
  it('never goes back', () => {
    expect(latestPhase('skills', 'background')).toBe('skills');
    expect(latestPhase('skills', 'closing')).toBe('closing');
    expect(latestPhase('skills', null)).toBe('skills');
  });
});

describe('isInterviewPhase', () => {
  it('knows the phase ids only', () => {
    expect(isInterviewPhase('motivation')).toBe(true);
    expect(isInterviewPhase('nonsense')).toBe(false);
    expect(isInterviewPhase(undefined)).toBe(false);
  });
});
