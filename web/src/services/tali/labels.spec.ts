import { describe, expect, it } from 'vitest';

import { taliReads, taliSourceKind, taliToolLabel } from './labels';
import type { TaliMessage } from './types';

const tool = (
  labelKey: string,
  labelParams: Record<string, string | number> = {},
  extra: Partial<TaliMessage> = {},
): TaliMessage => ({
  messageId: `t-${labelKey}-${JSON.stringify(labelParams)}`,
  role: 'tool',
  content: '',
  status: 'complete',
  createdAt: '2026-12-14T10:00:00.000Z',
  labelKey,
  labelParams,
  ...extra,
});

describe('taliToolLabel', () => {
  it('maps each tool key of the server to its web label', () => {
    expect(taliToolLabel('tali.tool.listApplications')).toEqual({
      id: 'listApplications',
      params: {},
    });
    expect(
      taliToolLabel('tali.tool.readApplication', { company: 'Qonto' }),
    ).toEqual({ id: 'readApplication', params: { company: 'Qonto' } });
    expect(taliToolLabel('tali.tool.readCv')).toEqual({
      id: 'readCv',
      params: {},
    });
    expect(taliToolLabel('tali.tool.readNote', { title: 'Call' })).toEqual({
      id: 'readNote',
      params: { title: 'Call' },
    });
    expect(taliToolLabel('tali.tool.readAgenda').id).toBe('readAgenda');
    expect(
      taliToolLabel('tali.tool.readSimulation', { company: 'Alan' }).id,
    ).toBe('readSimulation');
  });

  it('takes the variant without its parameter when the server left it out', () => {
    expect(taliToolLabel('tali.tool.readApplication', {})).toEqual({
      id: 'readApplicationAny',
      params: {},
    });
    expect(taliToolLabel('tali.tool.listNotes', { company: '  ' }).id).toBe(
      'listNotesAny',
    );
    expect(taliToolLabel('tali.tool.readNote').id).toBe('readNoteAny');
    expect(taliToolLabel('tali.tool.readSimulation').id).toBe(
      'readSimulationAny',
    );
  });

  it('gives a generic label to a key it does not know', () => {
    expect(taliToolLabel('tali.tool.readMinds', { x: 1 })).toEqual({
      id: 'other',
      params: {},
    });
    expect(taliToolLabel(undefined).id).toBe('other');
  });
});

describe('taliReads', () => {
  it('names each read once, in order, and keeps the failed ones apart', () => {
    const { read, failed } = taliReads([
      tool('tali.tool.readApplication', { company: 'Qonto' }),
      tool('tali.tool.readCv'),
      tool('tali.tool.readApplication', { company: 'Qonto' }),
      tool('tali.tool.readApplication', { company: 'Alan' }, { ok: false }),
      // Stored before `ok` was kept: the status says it.
      tool('tali.tool.readAgenda', {}, { status: 'error' }),
    ]);
    expect(read.map((l) => l.id)).toEqual(['readApplication', 'readCv']);
    expect(failed).toEqual([
      { id: 'readApplication', params: { company: 'Alan' } },
      { id: 'readAgenda', params: {} },
    ]);
  });
});

describe('taliSourceKind', () => {
  it('reads the label key first, then the kind, then a generic kind', () => {
    expect(taliSourceKind('tali.source.offer', 'offer')).toBe('offer');
    expect(taliSourceKind('tali.source.notes', 'offer')).toBe('notes');
    expect(taliSourceKind('tali.source.new', 'simulation')).toBe('simulation');
    expect(taliSourceKind('tali.source.new', 'video')).toBe('other');
  });
});
