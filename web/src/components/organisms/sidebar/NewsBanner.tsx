import NotificationBanner from '@/components/molecules/notification-banner';
import { useTranslation } from 'react-i18next';

/**
 * The "New" banner of the nav: in the sidebar, and in the account menu on a
 * phone, where there is no sidebar (backlog M1). Its link has no destination
 * yet.
 */
export const NewsBanner = ({ onDismiss }: { onDismiss: () => void }) => {
  const { t } = useTranslation('app');
  return (
    <NotificationBanner
      badge={t('sidebar.banner.badge')}
      title={t('sidebar.banner.title')}
      description={t('sidebar.banner.description')}
      ctaText={t('sidebar.banner.cta')}
      ctaIcon="arrow-right-up"
      onCtaClick={() => console.log('CTA clicked')}
      onDismiss={onDismiss}
    />
  );
};
