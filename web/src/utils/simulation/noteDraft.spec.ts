import { afterEach, describe, expect, it } from 'vitest';

import {
  clearNoteDraft,
  clearSimulationStorage,
  readNoteDraft,
  writeNoteDraft,
} from './noteDraft';

describe('noteDraft', () => {
  afterEach(() => {
    sessionStorage.clear();
    localStorage.clear();
  });

  it('reads a draft back for its scope only', () => {
    writeNoteDraft('a1', 'idea');
    expect(readNoteDraft('a1')).toBe('idea');
    expect(readNoteDraft('a2')).toBe('');
  });

  it('removes the draft when the text is blank', () => {
    writeNoteDraft('a1', 'idea');
    writeNoteDraft('a1', '  ');
    expect(sessionStorage.length).toBe(0);
  });

  it('clears another scope only when no scope is given', () => {
    writeNoteDraft('a1', 'idea');
    clearNoteDraft('a2');
    expect(readNoteDraft('a1')).toBe('idea');
    clearNoteDraft();
    expect(readNoteDraft('a1')).toBe('');
  });

  it('ignores a malformed draft', () => {
    sessionStorage.setItem('talkup.simulation.noteDraft', '{oops');
    expect(readNoteDraft('a1')).toBe('');
  });

  it('clears the draft and the saved call on logout', () => {
    writeNoteDraft('a1', 'idea');
    localStorage.setItem('talkup.simulation.call', '{}');
    clearSimulationStorage();
    expect(readNoteDraft('a1')).toBe('');
    expect(localStorage.getItem('talkup.simulation.call')).toBeNull();
  });
});
