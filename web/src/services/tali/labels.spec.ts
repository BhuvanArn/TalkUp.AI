import i18next from 'i18next';
import { describe, expect, it } from 'vitest';

import {
  SOURCE_ICONS,
  sourceCompany,
  taliPageChip,
  taliReads,
  taliSourceChip,
  taliSourceKind,
  taliToolLabel,
} from './labels';
import type { TaliContextSource, TaliMessage } from './types';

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
  it('names a file read again by its name, or any file without it', () => {
    expect(
      taliToolLabel('tali.tool.readAttachment', { name: 'Grille.pdf' }),
    ).toEqual({ id: 'readAttachment', params: { name: 'Grille.pdf' } });
    expect(taliToolLabel('tali.tool.readAttachment')).toEqual({
      id: 'readAttachmentAny',
      params: {},
    });
    expect(
      i18next.t('app:chat.tools.readAttachment.reading', {
        name: 'Grille.pdf',
      }),
    ).toBe('Reading the file “Grille.pdf”…');
  });

  it('names two files read apart', () => {
    const { read } = taliReads([
      tool('tali.tool.readAttachment', { name: 'a.pdf' }),
      tool('tali.tool.readAttachment', { name: 'b.png' }),
      tool('tali.tool.readAttachment', { name: 'a.pdf' }),
    ]);
    expect(read.map((r) => r.params.name)).toEqual(['a.pdf', 'b.png']);
  });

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

const source = (patch: Partial<TaliContextSource> = {}): TaliContextSource => ({
  kind: 'offer',
  id: 'a1',
  labelKey: 'tali.source.offer',
  updatedAt: '2026-12-14T10:00:00.000Z',
  applicationId: 'a1',
  group: { company: 'Qonto SA', jobTitle: 'PM', interviewAt: null },
  ...patch,
});

describe('sourceCompany', () => {
  it("takes the server's label, then the group's company, then its job", () => {
    expect(sourceCompany(source({ labelParams: { company: ' Qonto ' } }))).toBe(
      'Qonto',
    );
    expect(sourceCompany(source({ labelParams: { company: '  ' } }))).toBe(
      'Qonto SA',
    );
    expect(
      sourceCompany(
        source({ group: { company: ' ', jobTitle: 'PM', interviewAt: null } }),
      ),
    ).toBe('PM');
    expect(sourceCompany(source({ group: undefined }))).toBeUndefined();
  });
});

describe('taliSourceChip', () => {
  const t = i18next.getFixedT('en', 'app');

  it('names the kind and the company, with an icon per kind', () => {
    expect(taliSourceChip(source(), t)).toEqual({
      icon: SOURCE_ICONS.offer,
      label: 'Offer · Qonto SA',
      removeLabel: 'Stop using the Qonto SA offer',
    });
  });

  it('calls the CV « My CV », and an unnamed application untitled', () => {
    expect(
      taliSourceChip(
        source({ kind: 'cv', labelKey: 'tali.source.cv', group: undefined }),
        t,
      ),
    ).toEqual({
      icon: SOURCE_ICONS.cv,
      label: 'My CV',
      removeLabel: 'Stop using my CV',
    });
    expect(
      taliSourceChip(
        source({
          kind: 'notes',
          labelKey: 'tali.source.notes',
          group: undefined,
        }),
        t,
      ).label,
    ).toBe('Notes · Untitled application');
  });

  it('names the remove button without a company when there is none', () => {
    const untitled = (kind: TaliContextSource['kind']) =>
      taliSourceChip(
        source({ kind, labelKey: `tali.source.${kind}`, group: undefined }),
        t,
      );
    expect(untitled('application')).toEqual({
      icon: SOURCE_ICONS.application,
      label: 'Application · Untitled application',
      removeLabel: 'Stop using the untitled application',
    });
    expect(untitled('offer').removeLabel).toBe(
      'Stop using the offer of the untitled application',
    );
    expect(untitled('notes').removeLabel).toBe(
      'Stop using your notes on the untitled application',
    );
    expect(untitled('simulation').removeLabel).toBe(
      'Stop using your simulation for the untitled application',
    );
    expect(
      taliSourceChip(
        source({
          kind: 'application',
          labelKey: 'tali.source.application',
          group: undefined,
        }),
        i18next.getFixedT('fr', 'app'),
      ).removeLabel,
    ).toBe('Ne plus utiliser la candidature sans nom');
  });
});

describe('taliPageChip', () => {
  const t = i18next.getFixedT('en', 'app');

  it('names an application, its notes and its simulation like « Add »', () => {
    expect(taliPageChip({ kind: 'application', id: 'a1' }, 'Qonto', t)).toEqual(
      {
        icon: SOURCE_ICONS.application,
        label: 'Application · Qonto',
        removeLabel: 'Stop using the Qonto application',
      },
    );
    expect(taliPageChip({ kind: 'simulation', id: 'a1' }, 'Qonto', t)).toEqual({
      icon: SOURCE_ICONS.simulation,
      label: 'Simulation · Qonto',
      removeLabel: 'Stop using your Qonto simulation',
    });
    expect(taliPageChip({ kind: 'notes', id: 'a1' }, 'Qonto', t).label).toBe(
      'Notes · Qonto',
    );
    expect(
      taliPageChip({ kind: 'application', id: 'a1' }, undefined, t),
    ).toMatchObject({
      label: 'Application · Untitled application',
      removeLabel: 'Stop using the untitled application',
    });
    expect(taliPageChip({ kind: 'cv' }, undefined, t).label).toBe('My CV');
  });

  it('has words of its own for the agenda, all the notes and one note', () => {
    expect(taliPageChip({ kind: 'agenda' }, undefined, t)).toEqual({
      icon: 'agenda',
      label: 'My agenda',
      removeLabel: 'Stop using my agenda',
    });
    expect(taliPageChip({ kind: 'notes' }, undefined, t)).toEqual({
      icon: 'notes',
      label: 'All my notes',
      removeLabel: 'Stop using my notes',
    });
    expect(taliPageChip({ kind: 'note', id: 'n1' }, undefined, t)).toEqual({
      icon: 'notes',
      label: 'This note',
      removeLabel: 'Stop using this note',
    });
    const fr = i18next.getFixedT('fr', 'app');
    expect(taliPageChip({ kind: 'agenda' }, undefined, fr)).toMatchObject({
      label: 'Mon agenda',
      removeLabel: 'Ne plus utiliser mon agenda',
    });
  });
});
