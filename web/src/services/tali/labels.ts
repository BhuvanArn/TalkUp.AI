import type { IconName } from '@/components/atoms/icon/icon-map';
import type { TFunction } from 'i18next';

import type {
  TaliContextItem,
  TaliContextSource,
  TaliContextSourceKind,
  TaliMessage,
} from './types';

/**
 * The server names what Tali reads with keys of its own (`tali.tool.*` for a
 * read with a tool, `tali.source.*` for a row of « Ajouter »,
 * docs/architecture/tali-agent.md §7.3, §7.4). This maps them to the web's
 * keys under `app:chat.tools.*` and `app:chat.sources.*`. A key the web does
 * not know (a newer server) gets a generic label, never the raw key.
 */

/** A read with a tool, as `chat.tools.<id>.{reading,noun}`. */
export type TaliToolId =
  | 'listApplications'
  | 'readApplication'
  | 'readApplicationAny'
  | 'readCv'
  | 'listNotes'
  | 'listNotesAny'
  | 'readNote'
  | 'readNoteAny'
  | 'readAgenda'
  | 'readSimulation'
  | 'readSimulationAny'
  | 'readAttachment'
  | 'readAttachmentAny'
  | 'other';

interface ToolEntry {
  id: TaliToolId;
  /** The parameter the label needs, from the database */
  param?: 'company' | 'title' | 'name';
  /** The label to use when the server left that parameter out */
  bare?: TaliToolId;
}

const TOOLS: Record<string, ToolEntry> = {
  'tali.tool.listApplications': { id: 'listApplications' },
  'tali.tool.readApplication': {
    id: 'readApplication',
    param: 'company',
    bare: 'readApplicationAny',
  },
  'tali.tool.readCv': { id: 'readCv' },
  'tali.tool.listNotes': {
    id: 'listNotes',
    param: 'company',
    bare: 'listNotesAny',
  },
  'tali.tool.readNote': { id: 'readNote', param: 'title', bare: 'readNoteAny' },
  'tali.tool.readAgenda': { id: 'readAgenda' },
  'tali.tool.readSimulation': {
    id: 'readSimulation',
    param: 'company',
    bare: 'readSimulationAny',
  },
  // A file of the conversation, by its name (lot 5).
  'tali.tool.readAttachment': {
    id: 'readAttachment',
    param: 'name',
    bare: 'readAttachmentAny',
  },
};

export interface TaliToolLabel {
  id: TaliToolId;
  params: { company?: string; title?: string; name?: string };
}

/**
 * The web label of a read: its id under `chat.tools`, and the parameters it
 * needs. A label whose parameter is missing or empty takes its variant
 * without it (« Lecture d'une candidature… »).
 */
export const taliToolLabel = (
  labelKey: string | undefined,
  labelParams?: Record<string, string | number>,
): TaliToolLabel => {
  const entry = labelKey ? TOOLS[labelKey] : undefined;
  if (!entry) return { id: 'other', params: {} };
  if (!entry.param) return { id: entry.id, params: {} };
  const value = labelParams?.[entry.param];
  const text = value == null ? '' : String(value).trim();
  return text
    ? { id: entry.id, params: { [entry.param]: text } }
    : { id: entry.bare ?? 'other', params: {} };
};

const sameLabel = (a: TaliToolLabel, b: TaliToolLabel) =>
  a.id === b.id &&
  a.params.company === b.params.company &&
  a.params.title === b.params.title &&
  a.params.name === b.params.name;

/**
 * What an answer read with its tools, from the `tool` messages that follow it:
 * the reads that found something (each named once, in order), and the ones
 * that failed. A read still running, or stopped before `tool.end`, counts as
 * read: the server saved it.
 */
export const taliReads = (
  tools: TaliMessage[],
): { read: TaliToolLabel[]; failed: TaliToolLabel[] } => {
  const read: TaliToolLabel[] = [];
  const failed: TaliToolLabel[] = [];
  for (const m of tools) {
    const label = taliToolLabel(m.labelKey, m.labelParams);
    const ok = m.ok ?? m.status !== 'error';
    const list = ok ? read : failed;
    if (!list.some((l) => sameLabel(l, label))) list.push(label);
  }
  return { read, failed };
};

/** A row of « Ajouter », as `chat.sources.kind.<kind>`. */
export type TaliSourceKind = TaliContextSourceKind | 'other';

const SOURCES: Record<string, TaliContextSourceKind> = {
  'tali.source.cv': 'cv',
  'tali.source.application': 'application',
  'tali.source.offer': 'offer',
  'tali.source.notes': 'notes',
  'tali.source.simulation': 'simulation',
};

const KINDS = new Set<string>(Object.values(SOURCES));

/** The kind a row is shown as: its label key first, then its `kind`. */
export const taliSourceKind = (
  labelKey: string | undefined,
  kind: string,
): TaliSourceKind =>
  (labelKey && SOURCES[labelKey]) ||
  (KINDS.has(kind) ? (kind as TaliContextSourceKind) : 'other');

/** The icon of a row of « Ajouter », and of its chip in « Tali lit ». */
export const SOURCE_ICONS: Record<TaliSourceKind, IconName> = {
  cv: 'cv',
  application: 'applications',
  offer: 'tasks',
  notes: 'notes',
  simulation: 'simulations',
  other: 'documentation',
};

/** The company a row is shown under: the server's label first. */
export const sourceCompany = (source: TaliContextSource) => {
  const fromLabel = source.labelParams?.company;
  return (
    (fromLabel != null && String(fromLabel).trim()) ||
    source.group?.company?.trim() ||
    source.group?.jobTitle?.trim() ||
    undefined
  );
};

/** A chip of « Tali lit », translated; the caller gives it its key. */
export interface TaliSourceChip {
  icon: IconName;
  label: string;
  /** Name of its remove button */
  removeLabel: string;
}

/**
 * The chip of a document added with « + »: « Offre · Qonto », or « Mon CV »
 * for the CV. A row with no company is « Candidature sans nom », and its
 * remove label has a wording of its own, without the company.
 */
export const taliSourceChip = (
  source: TaliContextSource,
  t: TFunction<'app'>,
): TaliSourceChip =>
  chipOf(
    taliSourceKind(source.labelKey, source.kind),
    sourceCompany(source),
    t,
  );

/** A chip of a kind of « Ajouter », under its company if it has one. */
const chipOf = (
  kind: TaliSourceKind,
  named: string | undefined,
  t: TFunction<'app'>,
): TaliSourceChip => {
  const company = named ?? t('chat.sources.untitled');
  return {
    icon: SOURCE_ICONS[kind],
    label:
      kind === 'cv'
        ? t('chat.sources.kind.cv')
        : t('chat.sources.chip', {
            kind: t(`chat.sources.chipKind.${kind}`),
            company,
          }),
    removeLabel:
      named || kind === 'cv' || kind === 'other'
        ? t(`chat.sources.remove.${kind}`, { company })
        : t(`chat.sources.removeUntitled.${kind}`),
  };
};

/**
 * The chip of an element the page designates (docs/architecture/tali-agent.md
 * §5.2): the same words as « Ajouter » for an application, its notes or its
 * simulation, under `company` (its company, or its job when the company is
 * not known); words of its own for the agenda, all the notes and one note,
 * which « Ajouter » does not offer.
 */
export const taliPageChip = (
  item: TaliContextItem,
  company: string | undefined,
  t: TFunction<'app'>,
): TaliSourceChip => {
  switch (item.kind) {
    case 'agenda':
      return {
        icon: 'agenda',
        label: t('chat.context.chip.agenda'),
        removeLabel: t('chat.context.remove.agenda'),
      };
    case 'note':
      return {
        icon: 'notes',
        label: t('chat.context.chip.note'),
        removeLabel: t('chat.context.remove.note'),
      };
    case 'notes':
      if (!item.id) {
        return {
          icon: 'notes',
          label: t('chat.context.chip.notes'),
          removeLabel: t('chat.context.remove.notes'),
        };
      }
      return chipOf('notes', company, t);
    default:
      return chipOf(item.kind, company, t);
  }
};
