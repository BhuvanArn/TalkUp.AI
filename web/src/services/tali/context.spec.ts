import { describe, expect, it } from 'vitest';

import { heldBy, itemOf, keyOf, sameItem, toTaliContext } from './context';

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

describe('sameItem, itemOf, keyOf', () => {
  it('matches the same kind and id, a missing id as an empty one', () => {
    expect(
      sameItem({ kind: 'notes', id: 'a' }, { kind: 'notes', id: 'a' }),
    ).toBe(true);
    expect(
      sameItem({ kind: 'notes', id: 'a' }, { kind: 'offer', id: 'a' }),
    ).toBe(false);
    expect(
      sameItem({ kind: 'notes', id: 'a' }, { kind: 'notes', id: 'b' }),
    ).toBe(false);
    expect(sameItem({ kind: 'cv' }, { kind: 'cv', id: '' })).toBe(true);
  });

  it('turns a row into its element, and keys it by kind and id', () => {
    const row = {
      kind: 'offer' as const,
      id: 'a1',
      labelKey: 'tali.source.offer',
      updatedAt: '2026-12-14T10:00:00.000Z',
      applicationId: 'a1',
    };
    expect(itemOf(row)).toEqual({ kind: 'offer', id: 'a1' });
    expect(itemOf({ ...row, kind: 'cv', id: undefined })).toEqual({
      kind: 'cv',
    });
    expect(keyOf({ kind: 'offer', id: 'a1' })).toBe('offer:a1');
    expect(keyOf({ kind: 'cv' })).toBe('cv:');
  });
});

describe('heldBy', () => {
  const simulation = {
    kind: 'simulation' as const,
    id: 'i1',
    labelKey: 'tali.source.simulation',
    updatedAt: '2026-12-14T10:00:00.000Z',
    applicationId: 'a1',
  };

  it('finds the row as it is, or a simulation by its application', () => {
    expect(heldBy([{ kind: 'simulation', id: 'i1' }], simulation)).toEqual({
      kind: 'simulation',
      id: 'i1',
    });
    // The page names the simulation by its application's id.
    expect(heldBy([{ kind: 'simulation', id: 'a1' }], simulation)).toEqual({
      kind: 'simulation',
      id: 'a1',
    });
    expect(heldBy([{ kind: 'simulation', id: 'a2' }], simulation)).toBe(
      undefined,
    );
    // Only a simulation: the application itself is another element.
    expect(heldBy([{ kind: 'application', id: 'a1' }], simulation)).toBe(
      undefined,
    );
    expect(
      heldBy([{ kind: 'notes', id: 'a1' }], {
        ...simulation,
        kind: 'offer',
        id: 'a1',
      }),
    ).toBe(undefined);
  });
});
