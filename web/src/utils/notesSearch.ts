import type { NoteKind } from '@/services/notes/types';

/** Which notes the list shows. A note opened from it keeps this to go back. */
export interface NotesSearch {
  applicationId?: string;
  kind?: NoteKind;
}

const KINDS: readonly unknown[] = [
  'application',
  'simulation',
  'general',
] satisfies NoteKind[];

export const validateNotesSearch = (
  search: Record<string, unknown>,
): NotesSearch => ({
  applicationId:
    typeof search.applicationId === 'string' ? search.applicationId : undefined,
  kind: KINDS.includes(search.kind) ? (search.kind as NoteKind) : undefined,
});
