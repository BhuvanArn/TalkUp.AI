import { describe, expect, it } from 'vitest';

import { toTaliContext } from './context';

describe('toTaliContext', () => {
  it('maps each surface to its elements', () => {
    expect(toTaliContext(undefined)).toEqual([]);
    expect(toTaliContext({ surface: 'roadmap', applicationId: 'a' })).toEqual([
      { kind: 'application', id: 'a' },
    ]);
    expect(
      toTaliContext({ surface: 'next-interview', applicationId: 'a' }),
    ).toEqual([{ kind: 'application', id: 'a' }]);
    expect(
      toTaliContext({ surface: 'simulation', applicationId: 'a' }),
    ).toEqual([
      { kind: 'simulation', id: 'a' },
      { kind: 'application', id: 'a' },
    ]);
    expect(toTaliContext({ surface: 'notes', noteId: 'n' })).toEqual([
      { kind: 'note', id: 'n' },
    ]);
    expect(toTaliContext({ surface: 'notes', applicationId: 'a' })).toEqual([
      { kind: 'notes', id: 'a' },
    ]);
    expect(toTaliContext({ surface: 'notes' })).toEqual([{ kind: 'notes' }]);
    expect(toTaliContext({ surface: 'agenda' })).toEqual([{ kind: 'agenda' }]);
    expect(toTaliContext({ surface: 'cv' })).toEqual([{ kind: 'cv' }]);
    expect(toTaliContext({ surface: 'cv', applicationId: 'a' })).toEqual([
      { kind: 'application', id: 'a' },
    ]);
  });

  it('sends nothing for an application surface without its id', () => {
    expect(toTaliContext({ surface: 'roadmap' })).toEqual([]);
    expect(toTaliContext({ surface: 'simulation' })).toEqual([]);
  });
});
