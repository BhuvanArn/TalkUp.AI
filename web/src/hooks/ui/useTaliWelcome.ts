import { useLocale } from '@/hooks/i18n/useLocale';
import type { ChatContext } from '@/services/ai/types';
import { useApplications } from '@/services/applications/hooks';
import type { Application } from '@/services/applications/types';
import { isDayAhead } from '@/utils/date-input';
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';

export interface TaliWelcome {
  /** Group label above the suggestions, e.g. "For Qonto, Thursday 10 Dec at 2:00 pm". Absent for generic suggestions. */
  label?: string;
  /** Three questions, ready to drop into the message field. */
  suggestions: string[];
  /**
   * The application the suggestions are about. The widget keeps them while a
   * chip of « Tali lit » still carries it, and shows `unscoped` otherwise.
   */
  scope?: { applicationId: string; companyName: string };
  /** The generic welcome, for when no chip carries `scope` any more. */
  unscoped?: TaliWelcome;
  /** What the page designates, or the next interview on a page without context. */
  context?: ChatContext;
  /** The application Tali grounds on: the page's, or the next interview's. */
  candidateId?: string;
  /** Applications still loading: the suggestions are not known yet. */
  loading?: boolean;
}

/** The next interview still to come, among applications not rejected. Its
 * date is a day: today's interview is still to come. */
const nextInterview = (apps: Application[], now: Date) =>
  apps
    .filter(
      (a) =>
        a.interviewAt &&
        a.status !== 'rejected' &&
        isDayAhead(a.interviewAt, now),
    )
    .sort(
      (a, b) =>
        new Date(a.interviewAt as string).getTime() -
        new Date(b.interviewAt as string).getTime(),
    )[0];

/**
 * Builds Tali's welcome suggestions from the user's own data (piste B of
 * docs/design/pistes/tali-avatar-accueil): the application of the page when
 * there is one; on a page with no context of its own, the next interview to
 * come. Otherwise (no application, or a page grounded on something else, such
 * as the agenda or a note), three generic coaching questions.
 *
 * The grounding context follows the same choice. What is sent is decided by
 * the widget, from the chips of « Tali lit ».
 */
export const useTaliWelcome = (
  pageContext: ChatContext | undefined,
  { enabled }: { enabled: boolean },
): TaliWelcome => {
  const { t } = useTranslation('app');
  const { intlLocale } = useLocale();
  const { data: apps, isPending } = useApplications({ enabled });

  return useMemo(() => {
    const generic: TaliWelcome = {
      suggestions: [
        t('chat.welcome.generic.next'),
        t('chat.welcome.generic.intro'),
        t('chat.welcome.generic.star'),
      ],
    };
    // Wait for the applications rather than swap the suggestions under the
    // user's pointer once they arrive.
    if (isPending) {
      return { suggestions: [], context: pageContext, loading: true };
    }

    const list = apps ?? [];
    const fromPage = pageContext?.applicationId
      ? list.find((a) => a.applicationId === pageContext.applicationId)
      : undefined;
    const app =
      fromPage ?? (pageContext ? undefined : nextInterview(list, new Date()));
    const company = app?.companyName?.trim();

    if (!app || !company) {
      // Keep the page's own grounding even when the application is unknown here.
      return { ...generic, context: pageContext };
    }

    const context: ChatContext = fromPage
      ? (pageContext as ChatContext)
      : { surface: 'next-interview', applicationId: app.applicationId };

    // The day alone: the hour it is stored at was never chosen by the user.
    const when =
      app.interviewAt && isDayAhead(app.interviewAt, new Date())
        ? new Intl.DateTimeFormat(intlLocale, {
            weekday: 'long',
            day: 'numeric',
            month: 'short',
          }).format(new Date(app.interviewAt))
        : undefined;

    // Only offer a roadmap summary when the grounding carries one: the roadmap
    // page, or the next interview once its roadmap exists (a match score).
    const hasRoadmap =
      context.surface === 'roadmap' ||
      (context.surface === 'next-interview' && app.matchScore != null);

    return {
      label: when
        ? t('chat.welcome.forInterview', { company, date: when })
        : t('chat.welcome.forCompany', { company }),
      suggestions: [
        t('chat.welcome.company.prepare', { company }),
        t('chat.welcome.company.askRecruiter'),
        hasRoadmap
          ? t('chat.welcome.company.roadmap')
          : t('chat.welcome.generic.intro'),
      ],
      scope: { applicationId: app.applicationId, companyName: company },
      unscoped: generic,
      context,
      candidateId: app.applicationId,
    };
  }, [apps, isPending, pageContext, intlLocale, t]);
};
