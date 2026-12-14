import {
  RECRUITER_PERSONAS,
  type RecruiterPersonaId,
} from '@/config/recruiter-personas';
import type { ApplicationSimulation } from '@/services/applications/types';

export const recruiterName = (personaId: string) =>
  (
    RECRUITER_PERSONAS.find(
      (persona) => persona.id === (personaId as RecruiterPersonaId),
    ) ?? RECRUITER_PERSONAS[0]
  ).name;

export const shortDate = (iso: string, locale: string) =>
  new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short' }).format(
    new Date(iso),
  );

/**
 * Date of each simulation as listed. Two on the same day with the same
 * recruiter also show their time, to be told apart.
 */
export const listDates = (
  simulations: ApplicationSimulation[],
  locale: string,
): Map<string, string> => {
  const label = (item: ApplicationSimulation) =>
    `${shortDate(item.createdAt, locale)} ${item.personaId}`;
  const counts = new Map<string, number>();
  for (const item of simulations) {
    counts.set(label(item), (counts.get(label(item)) ?? 0) + 1);
  }
  return new Map(
    simulations.map((item) => {
      const date = shortDate(item.createdAt, locale);
      if (counts.get(label(item)) === 1) return [item.interviewId, date];
      const time = new Intl.DateTimeFormat(locale, {
        hour: '2-digit',
        minute: '2-digit',
      }).format(new Date(item.createdAt));
      return [item.interviewId, `${date} ${time}`];
    }),
  );
};
