import { afterEach, describe, expect, it } from 'vitest';

import {
  clearAllNoteDrafts,
  clearNoteDraft,
  clearNoteDraftIfSaved,
  clearSimulationStorage,
  readNoteDraft,
  writeNoteDraft,
} from './noteDraft';

describe('noteDraft', () => {
  afterEach(() => {
    sessionStorage.clear();
    localStorage.clear();
  });

  it('keeps one draft per application', () => {
    writeNoteDraft('a1', 'idea one');
    writeNoteDraft('a2', 'idea two');
    expect(readNoteDraft('a1')).toBe('idea one');
    expect(readNoteDraft('a2')).toBe('idea two');
    expect(sessionStorage.getItem('talkup.simulation.noteDraft:a1')).toBe(
      'idea one',
    );
    clearNoteDraft('a1');
    expect(readNoteDraft('a1')).toBe('');
    expect(readNoteDraft('a2')).toBe('idea two');
  });

  it('removes the draft when the text is blank', () => {
    writeNoteDraft('a1', 'idea');
    writeNoteDraft('a1', '  ');
    expect(sessionStorage.length).toBe(0);
  });

  it('clears a draft only once a save holds it', () => {
    writeNoteDraft('a1', 'idea plus more');
    clearNoteDraftIfSaved('a1', 'idea');
    expect(readNoteDraft('a1')).toBe('idea plus more');
    clearNoteDraftIfSaved('a1', 'server\n\nidea plus more');
    expect(readNoteDraft('a1')).toBe('');
  });

  it('clears every draft by prefix, and nothing else', () => {
    writeNoteDraft('a1', 'one');
    writeNoteDraft('a2', 'two');
    sessionStorage.setItem('other', 'kept');
    clearAllNoteDrafts();
    expect(readNoteDraft('a1')).toBe('');
    expect(readNoteDraft('a2')).toBe('');
    expect(sessionStorage.getItem('other')).toBe('kept');
  });

  it('clears the drafts and the saved call on logout', () => {
    writeNoteDraft('a1', 'idea');
    writeNoteDraft('a2', 'other idea');
    localStorage.setItem('talkup.simulation.call', '{}');
    clearSimulationStorage();
    expect(readNoteDraft('a1')).toBe('');
    expect(readNoteDraft('a2')).toBe('');
    expect(localStorage.getItem('talkup.simulation.call')).toBeNull();
  });
});
