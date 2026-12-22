import { differenceInCalendarDays } from 'date-fns/differenceInCalendarDays';

import type { Application, ApplicationStatus } from './types';

/**
 * The three steps of an application on a phone (pistes m1-mobile-bis, B):
 * accepted and rejected share the last one, the answer.
 */
export type TrackStep = 'sent' | 'interview' | 'answer';

export const TRACK_STEPS: readonly TrackStep[] = [
  'sent',
  'interview',
  'answer',
];

export const stepOf = (status: ApplicationStatus): TrackStep =>
  status === 'accepted' || status === 'rejected' ? 'answer' : status;

/** An interview this close or closer comes up in the "next step" card. */
export const NEXT_INTERVIEW_DAYS = 14;
/** A sent application this old or older, with no interview, is worth a
 * follow-up. */
export const FOLLOW_UP_DAYS = 7;

export type NextStep =
  | { kind: 'interview'; application: Application; days: number }
  | { kind: 'followUp'; application: Application; days: number };

/**
 * What the user should do next, for the card at the top of the list on a
 * phone: the closest interview within two weeks; else the oldest application
 * sent a week ago or more with no interview, to follow up; else nothing.
 * `days` counts calendar days (until the interview, or since sending).
 */
export const pickNextStep = (
  applications: readonly Application[],
  now: Date = new Date(),
): NextStep | null => {
  const interviews = applications
    .filter((app) => app.status === 'interview' || app.status === 'sent')
    .flatMap((app) => {
      if (!app.interviewAt) return [];
      const days = differenceInCalendarDays(new Date(app.interviewAt), now);
      return days >= 0 && days <= NEXT_INTERVIEW_DAYS
        ? [{ application: app, days }]
        : [];
    })
    .sort((a, b) => a.days - b.days);
  if (interviews.length > 0) {
    return { kind: 'interview', ...interviews[0] };
  }

  const waiting = applications
    .filter((app) => app.status === 'sent' && !app.interviewAt)
    .map((app) => ({
      application: app,
      days: differenceInCalendarDays(now, new Date(app.appliedAt)),
    }))
    .filter(({ days }) => days >= FOLLOW_UP_DAYS)
    .sort((a, b) => b.days - a.days);
  if (waiting.length > 0) {
    return { kind: 'followUp', ...waiting[0] };
  }

  return null;
};
