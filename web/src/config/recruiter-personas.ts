import type { ParseKeys } from 'i18next';

/** Ids accepted by the server. Unknown values fall back to Sophie. */
export const PERSONA_IDS = [
  'sophie-martin',
  'louis-moreau',
  'marc-bernard',
] as const;

export type RecruiterPersonaId = (typeof PERSONA_IDS)[number];

export const DEFAULT_PERSONA_ID: RecruiterPersonaId = 'sophie-martin';

const STORAGE_KEY = 'talkup.recruiter.personaId';

export interface RecruiterPersonaOption {
  id: RecruiterPersonaId;
  name: string;
  roleKey: ParseKeys<'app'>;
  descriptionKey: ParseKeys<'app'>;
  levelKey: ParseKeys<'app'>;
}

export const RECRUITER_PERSONAS: readonly RecruiterPersonaOption[] = [
  {
    id: 'sophie-martin',
    name: 'Sophie Martin',
    roleKey: 'recruiter.personas.sophie.role',
    descriptionKey: 'recruiter.personas.sophie.description',
    levelKey: 'recruiter.personas.levels.supportive',
  },
  {
    id: 'louis-moreau',
    name: 'Louis Moreau',
    roleKey: 'recruiter.personas.louis.role',
    descriptionKey: 'recruiter.personas.louis.description',
    levelKey: 'recruiter.personas.levels.technical',
  },
  {
    id: 'marc-bernard',
    name: 'Marc Bernard',
    roleKey: 'recruiter.personas.marc.role',
    descriptionKey: 'recruiter.personas.marc.description',
    levelKey: 'recruiter.personas.levels.challenging',
  },
];

export function isRecruiterPersonaId(
  value: string | null | undefined,
): value is RecruiterPersonaId {
  return (
    typeof value === 'string' &&
    (PERSONA_IDS as readonly string[]).includes(value)
  );
}

export function getRecruiterPersona(
  id: string | null | undefined,
): RecruiterPersonaOption {
  return (
    RECRUITER_PERSONAS.find((persona) => persona.id === id) ??
    RECRUITER_PERSONAS[0]
  );
}

export function readStoredPersonaId(): RecruiterPersonaId | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.sessionStorage.getItem(STORAGE_KEY);
    return isRecruiterPersonaId(raw) ? raw : null;
  } catch {
    return null;
  }
}

export function storePersonaId(id: RecruiterPersonaId): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.setItem(STORAGE_KEY, id);
  } catch {
    // sessionStorage may be blocked — the in-memory choice still applies.
  }
}

export function clearStoredPersonaId(): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    // ignore
  }
}
