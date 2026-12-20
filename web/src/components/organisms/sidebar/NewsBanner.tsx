import NotificationBanner from '@/components/molecules/notification-banner';
import useNewsBannerStore from '@/stores/useNewsBannerStore';
import { useTranslation } from 'react-i18next';

/**
 * The "New" banner of the nav: in the sidebar, and in the account menu on a
 * phone, where there is no sidebar (backlog M1). Closed in one, it is closed in
 * both (`useNewsBannerStore`). Its link has no destination yet.
 */
export const NewsBanner = () => {
  const { t } = useTranslation('app');
  const dismissed = useNewsBannerStore((s) => s.dismissed);
  const dismiss = useNewsBannerStore((s) => s.dismiss);
  if (dismissed) return null;
  return (
    <NotificationBanner
      badge={t('sidebar.banner.badge')}
      title={t('sidebar.banner.title')}
      description={t('sidebar.banner.description')}
      ctaText={t('sidebar.banner.cta')}
      ctaIcon="arrow-right-up"
      onCtaClick={() => console.log('CTA clicked')}
      onDismiss={dismiss}
    />
  );
};
