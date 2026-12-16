import type { ChatContext } from '../ai/types';
import type { TaliContextItem, TaliContextSource } from './types';

/** Elements Tali reads with one message, at most (§5.1). */
export const TALI_CONTEXT_MAX = 6;

/** Same element: same kind and same id. */
export const sameItem = (a: TaliContextItem, b: TaliContextItem) =>
  a.kind === b.kind && (a.id ?? '') === (b.id ?? '');

/** The « Tali lit » element a row of « Ajouter » stands for. */
export const itemOf = (source: TaliContextSource): TaliContextItem => ({
  kind: source.kind,
  ...(source.id ? { id: source.id } : {}),
});

/** A key for an element of « Tali lit »: its kind and its id. */
export const keyOf = (item: TaliContextItem) => `${item.kind}:${item.id ?? ''}`;

/**
 * The element of « Tali lit » that already stands for a row of « Ajouter »,
 * if any. A `simulation` row carries its interview's id, while the page
 * designates the simulation by its application's id (`toTaliContext`): both
 * name the same simulation, which must be neither sent nor counted twice.
 */
export const heldBy = (
  selected: TaliContextItem[],
  source: TaliContextSource,
): TaliContextItem | undefined => {
  const own = itemOf(source);
  return (
    selected.find((i) => sameItem(i, own)) ??
    (source.kind === 'simulation' && source.applicationId
      ? selected.find((i) =>
          sameItem(i, { kind: 'simulation', id: source.applicationId }),
        )
      : undefined)
  );
};

/**
 * What the page designates, as « Tali lit » elements
 * (docs/architecture/tali-agent.md §5.2). Identifiers only: the server reloads
 * the data under the user's ownership.
 */
export const toTaliContext = (
  context: ChatContext | undefined,
): TaliContextItem[] => {
  if (!context) return [];
  const { surface, applicationId, noteId } = context;
  switch (surface) {
    case 'roadmap':
    case 'next-interview':
      return applicationId ? [{ kind: 'application', id: applicationId }] : [];
    case 'simulation':
      return applicationId
        ? [
            { kind: 'simulation', id: applicationId },
            { kind: 'application', id: applicationId },
          ]
        : [];
    case 'cv':
      return applicationId
        ? [{ kind: 'application', id: applicationId }]
        : [{ kind: 'cv' }];
    case 'notes':
      if (noteId) return [{ kind: 'note', id: noteId }];
      return [
        { kind: 'notes', ...(applicationId ? { id: applicationId } : {}) },
      ];
    case 'agenda':
      return [{ kind: 'agenda' }];
    default:
      return [];
  }
};
