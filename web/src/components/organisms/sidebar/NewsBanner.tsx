import NotificationBanner from '@/components/molecules/notification-banner';
import { useNavigation } from '@/contexts/NavigationContext';
import useNewsBannerStore from '@/stores/useNewsBannerStore';
import { useNavigate, useRouterState } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';

/** Change it with the text and the destination: everybody sees the new one. */
const NEWS = 'offer-as-text';
const DESTINATION = '/cv-analysis';

/**
 * The "New" banner of the nav: in the sidebar, and in the account menu on a
 * phone, where there is no sidebar (backlog M1). It tells one thing the app can
 * do since recently, and opens it. Opened or closed, in either place, it does
 * not come back (`useNewsBannerStore`). Not shown on the page it opens, nor in
 * the organization view: the news is for candidates.
 */
export const NewsBanner = () => {
  const { t } = useTranslation('app');
  const navigate = useNavigate();
  const { contextType } = useNavigation();
  const seen = useNewsBannerStore((s) => s.seen);
  const markSeen = useNewsBannerStore((s) => s.markSeen);
  const isThere = useRouterState({
    select: (s) => s.location.pathname === DESTINATION,
  });
  if (seen === NEWS || isThere || contextType === 'organization') return null;
  return (
    <NotificationBanner
      badge={t('sidebar.banner.badge')}
      title={t('sidebar.banner.title')}
      description={t('sidebar.banner.description')}
      ctaText={t('sidebar.banner.cta')}
      ctaIcon="arrow-right"
      onCtaClick={() => {
        // First: a full localStorage makes `markSeen` throw.
        navigate({ to: DESTINATION, search: { offer: 'text' } });
        markSeen(NEWS);
      }}
      onDismiss={() => markSeen(NEWS)}
    />
  );
};
