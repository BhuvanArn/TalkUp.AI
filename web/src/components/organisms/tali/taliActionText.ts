import { STATUS_LABEL_KEYS } from '@/components/molecules/application-card';
import type { ApplicationStatus } from '@/services/applications/types';
import type { TaliAction, TaliActionType } from '@/services/tali/types';
import { dayToDate } from '@/utils/date-input';
import { differenceInCalendarDays } from 'date-fns';
import type { TFunction } from 'i18next';

/** The i18n group of each action type, under `chat.actions.types`. */
export const TALI_ACTION_KEYS = {
  'application.rename': 'applicationRename',
  'application.set_status': 'applicationSetStatus',
  'application.set_interview_day': 'applicationSetInterviewDay',
  'note.create': 'noteCreate',
  'note.append': 'noteAppend',
  'agenda.create_event': 'agendaCreateEvent',
  'agenda.move_event': 'agendaMoveEvent',
} as const satisfies Record<TaliActionType, string>;

type AppT = TFunction<'app'>;

const str = (value: unknown) =>
  value === undefined || value === null ? '' : String(value);

/** « mar. 12 janv. », with the year only when it is not this one. */
const shortDate = (date: Date, locale: string, now: Date) =>
  date.toLocaleDateString(locale, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    ...(date.getFullYear() === now.getFullYear() ? {} : { year: 'numeric' }),
  });

const time = (date: Date, locale: string) =>
  date.toLocaleTimeString(locale, { hour: 'numeric', minute: '2-digit' });

/** When an event takes place: a day and its hours, or the whole day. */
export const taliEventWhen = (
  t: AppT,
  locale: string,
  start: string,
  end: unknown,
  allDay: boolean,
  now = new Date(),
): string => {
  const from = new Date(start);
  const date = shortDate(from, locale, now);
  if (allDay) return t('chat.actions.allDay', { date });
  const to = end ? new Date(String(end)) : null;
  return to
    ? t('chat.actions.when', {
        date,
        start: time(from, locale),
        end: time(to, locale),
      })
    : t('chat.actions.at', { date, time: time(from, locale) });
};

/** The title of an action in its state, from its type. */
export const taliActionTitle = (t: AppT, action: TaliAction): string => {
  const group = TALI_ACTION_KEYS[action.type];
  if (action.editedByUser) return t('chat.actions.editedByUser');
  switch (action.status) {
    case 'expired':
      return t('chat.actions.expired');
    case 'done':
    case 'pending':
      if (
        action.type === 'application.set_interview_day' &&
        !action.labelParams.day
      ) {
        return t(
          action.status === 'done'
            ? 'chat.actions.types.applicationSetInterviewDay.doneClear'
            : 'chat.actions.types.applicationSetInterviewDay.pendingClear',
        );
      }
      return t(`chat.actions.types.${group}.${action.status}`);
    default:
      return t(`chat.actions.types.${group}.${action.status}`);
  }
};

/** What the action changes, with the names and dates of its receipt. */
export const taliActionDetail = (
  t: AppT,
  action: TaliAction,
  locale: string,
  now = new Date(),
): string => {
  const p = action.labelParams;
  switch (action.type) {
    case 'application.rename':
      return p.to
        ? t('chat.actions.types.applicationRename.detail', {
            from: str(p.from),
            to: str(p.to),
          })
        : t('chat.actions.types.applicationRename.detailOffer', {
            from: str(p.from),
          });
    case 'application.set_status': {
      const status = (value: unknown) =>
        STATUS_LABEL_KEYS[value as ApplicationStatus]
          ? t(STATUS_LABEL_KEYS[value as ApplicationStatus])
          : str(value);
      return t('chat.actions.types.applicationSetStatus.detail', {
        name: str(p.name),
        from: status(p.from),
        to: status(p.to),
      });
    }
    case 'application.set_interview_day':
      return p.day
        ? t('chat.actions.types.applicationSetInterviewDay.detail', {
            name: str(p.name),
            day: dayToDate(str(p.day)).toLocaleDateString(locale, {
              weekday: 'long',
              day: 'numeric',
              month: 'long',
              year: 'numeric',
            }),
          })
        : t('chat.actions.types.applicationSetInterviewDay.detailClear', {
            name: str(p.name),
          });
    case 'note.create':
      return p.name
        ? t('chat.actions.types.noteCreate.detailApplication', {
            title: str(p.title),
            name: str(p.name),
          })
        : t('chat.actions.types.noteCreate.detail', { title: str(p.title) });
    case 'note.append':
      return t('chat.actions.types.noteAppend.detail', { title: str(p.title) });
    case 'agenda.create_event':
      return t('chat.actions.types.agendaCreateEvent.detail', {
        title: str(p.title),
        when: taliEventWhen(t, locale, str(p.start), p.end, !!p.allDay, now),
      });
    case 'agenda.move_event': {
      const from = new Date(str(p.fromStart));
      return t('chat.actions.types.agendaMoveEvent.detail', {
        title: str(p.title),
        from: t('chat.actions.at', {
          date: shortDate(from, locale, now),
          time: time(from, locale),
        }),
        when: taliEventWhen(t, locale, str(p.start), p.end, !!p.allDay, now),
      });
    }
  }
};

/** « En attente jusqu'à demain 14:32. », from the end of the 24 hours. */
export const taliPendingUntil = (
  t: AppT,
  expiresAt: string,
  locale: string,
  now = new Date(),
): string => {
  const until = new Date(expiresAt);
  const days = differenceInCalendarDays(until, now);
  const at = time(until, locale);
  if (days === 0) return t('chat.actions.pendingUntil.today', { time: at });
  if (days === 1) return t('chat.actions.pendingUntil.tomorrow', { time: at });
  return t('chat.actions.pendingUntil.date', {
    date: shortDate(until, locale, now),
    time: at,
  });
};
