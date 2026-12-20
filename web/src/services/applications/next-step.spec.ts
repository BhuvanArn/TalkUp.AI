import { describe, expect, it } from 'vitest';

import { pickNextStep, stepOf } from './next-step';
import type { Application } from './types';

const NOW = new Date('2026-12-20T09:00:00');

const make = (
  id: string,
  status: Application['status'],
  extra: Partial<Application> = {},
): Application => ({
  applicationId: id,
  companyName: `Co ${id}`,
  jobTitle: 'Role',
  customName: null,
  status,
  offerUrl: null,
  offerDetails: null,
  cvDetails: null,
  appliedAt: '2026-12-18T10:00:00',
  interviewAt: null,
  updatedAt: '2026-12-18T10:00:00',
  matchScore: null,
  matchScoreStatus: 'failed',
  ...extra,
});

describe('stepOf', () => {
  it('puts accepted and rejected on the answer step', () => {
    expect(stepOf('sent')).toBe('sent');
    expect(stepOf('interview')).toBe('interview');
    expect(stepOf('accepted')).toBe('answer');
    expect(stepOf('rejected')).toBe('answer');
  });
});

describe('pickNextStep', () => {
  it('picks the closest interview within two weeks', () => {
    const step = pickNextStep(
      [
        make('far', 'interview', { interviewAt: '2026-12-30T00:00:00' }),
        make('near', 'interview', { interviewAt: '2026-12-22T00:00:00' }),
        make('past', 'interview', { interviewAt: '2026-12-19T00:00:00' }),
      ],
      NOW,
    );
    expect(step).toMatchObject({ kind: 'interview', days: 2 });
    expect(step?.application.applicationId).toBe('near');
  });

  it('counts an interview today as zero days', () => {
    const step = pickNextStep(
      [make('a', 'interview', { interviewAt: '2026-12-20T00:00:00' })],
      NOW,
    );
    expect(step).toMatchObject({ kind: 'interview', days: 0 });
  });

  it('skips interviews beyond two weeks and closed applications', () => {
    expect(
      pickNextStep(
        [
          make('far', 'interview', { interviewAt: '2027-01-10T00:00:00' }),
          make('won', 'accepted', { interviewAt: '2026-12-21T00:00:00' }),
        ],
        NOW,
      ),
    ).toBeNull();
  });

  it('falls back to the oldest sent application a week old or more', () => {
    const step = pickNextStep(
      [
        make('fresh', 'sent', { appliedAt: '2026-12-17T10:00:00' }),
        make('old', 'sent', { appliedAt: '2026-12-01T10:00:00' }),
        make('older', 'sent', { appliedAt: '2026-11-20T10:00:00' }),
        make('lost', 'rejected', { appliedAt: '2026-10-01T10:00:00' }),
      ],
      NOW,
    );
    expect(step).toMatchObject({ kind: 'followUp', days: 30 });
    expect(step?.application.applicationId).toBe('older');
  });

  it('suggests nothing when every application is recent', () => {
    expect(pickNextStep([make('fresh', 'sent')], NOW)).toBeNull();
    expect(pickNextStep([], NOW)).toBeNull();
  });
});
