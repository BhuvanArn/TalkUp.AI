import type { TaliAction } from '@/services/tali/types';
import i18next from 'i18next';
import { describe, expect, it } from 'vitest';

import {
  taliActionDetail,
  taliActionTitle,
  taliEventWhen,
  taliPendingUntil,
} from './taliActionText';

const t = i18next.getFixedT('en', 'app');
const fr = i18next.getFixedT('fr', 'app');
const NOW = new Date(2026, 11, 19, 14, 0);

const action = (over: Partial<TaliAction>): TaliAction => ({
  actionId: 'x1',
  messageId: 'm1',
  type: 'application.rename',
  status: 'done',
  target: { kind: 'application', id: 'a1' },
  labelParams: {},
  createdAt: NOW.toISOString(),
  expiresAt: null,
  ...over,
});

describe('taliActionTitle', () => {
  it('names every type when done and when pending', () => {
    const titles = (
      [
        'application.rename',
        'application.set_status',
        'application.set_interview_day',
        'note.create',
        'note.append',
        'agenda.create_event',
        'agenda.move_event',
      ] as const
    ).map((type) => [
      taliActionTitle(t, action({ type, labelParams: { day: '2027-01-12' } })),
      taliActionTitle(
        fr,
        action({ type, status: 'pending', labelParams: { day: '2027-01-12' } }),
      ),
    ]);
    expect(titles).toEqual([
      ['Application renamed', 'Renommer la candidature\u00a0?'],
      ['Status changed', 'Changer le statut\u00a0?'],
      ['Interview date set', 'Fixer la date d’entretien\u00a0?'],
      ['Note created', 'Créer une note\u00a0?'],
      ['Added to the note', 'Compléter la note\u00a0?'],
      ['Added to your agenda', 'Ajouter à l’agenda\u00a0?'],
      ['Event moved', 'Déplacer l’événement\u00a0?'],
    ]);
  });

  it('says an interview date removed, and a change the user made instead', () => {
    expect(
      taliActionTitle(
        t,
        action({
          type: 'application.set_interview_day',
          labelParams: { day: '' },
        }),
      ),
    ).toBe('Interview date removed');
    expect(
      taliActionTitle(t, action({ status: 'cancelled', editedByUser: true })),
    ).toBe('Saved with your changes');
  });
});

describe('taliActionDetail', () => {
  it('writes the status in words, and a name given back to the offer', () => {
    expect(
      taliActionDetail(
        t,
        action({
          type: 'application.set_status',
          labelParams: { name: 'Qonto', from: 'sent', to: 'interview' },
        }),
        'en-US',
        NOW,
      ),
    ).toBe('Qonto: Sent → Interview');
    expect(
      taliActionDetail(
        t,
        action({ labelParams: { from: 'Qonto · Backend', to: '' } }),
        'en-US',
        NOW,
      ),
    ).toBe('“Qonto · Backend” → the job offer’s title');
  });

  it('names the note and its application', () => {
    expect(
      taliActionDetail(
        fr,
        action({
          type: 'note.create',
          labelParams: { title: 'Préparer Qonto', name: 'Qonto' },
        }),
        'fr-FR',
        NOW,
      ),
    ).toBe('«\u00a0Préparer Qonto\u00a0», sur la candidature Qonto');
  });

  it('dates an interview day in the language, without moving it', () => {
    expect(
      taliActionDetail(
        fr,
        action({
          type: 'application.set_interview_day',
          labelParams: { name: 'Qonto', day: '2027-01-12' },
        }),
        'fr-FR',
        NOW,
      ),
    ).toBe('Qonto\u00a0: mardi 12 janvier 2027');
  });
});

describe('taliEventWhen', () => {
  it('drops the year of this year, and says a whole day', () => {
    const start = new Date(2026, 11, 22, 9, 0).toISOString();
    expect(taliEventWhen(t, 'en-US', start, null, true, NOW)).toBe(
      'Tue, Dec 22, all day',
    );
    expect(
      taliEventWhen(
        fr,
        'fr-FR',
        start,
        new Date(2026, 11, 22, 10, 30).toISOString(),
        false,
        NOW,
      ),
    ).toBe('mar. 22 déc., 9:00 – 10:30');
  });
});

describe('taliPendingUntil', () => {
  it('says today, tomorrow, or the date', () => {
    const until = (d: Date) =>
      taliPendingUntil(t, d.toISOString(), 'en-US', NOW);
    expect(until(new Date(2026, 11, 19, 18, 0))).toBe(
      'Pending until today 6:00 PM.',
    );
    expect(until(new Date(2026, 11, 20, 14, 32))).toBe(
      'Pending until tomorrow 2:32 PM.',
    );
    expect(until(new Date(2026, 11, 22, 9, 5))).toBe(
      'Pending until Tue, Dec 22, 9:05 AM.',
    );
    expect(
      taliPendingUntil(
        fr,
        new Date(2026, 11, 20, 14, 32).toISOString(),
        'fr-FR',
        NOW,
      ),
    ).toBe('En attente jusqu’à demain 14:32.');
  });
});
