import { Badge } from '@/components/atoms/badge';
import { Icon } from '@/components/atoms/icon';
import { useTranslation } from 'react-i18next';

/**
 * IntegrationsSettings
 *
 * The "Integrations" tab of the profile settings. The sidebar's "Link
 * Integrations" row moved here (backlog G1). No service is wired yet, so each
 * one says "Coming soon" instead of offering a button that does nothing.
 * Google Calendar is not listed: its connection lives on the Agenda page, so
 * TalkUp only asks for it where it is used.
 */
export function IntegrationsSettings() {
  const { t } = useTranslation('settings');

  return (
    <section className="rounded-card border border-border bg-surface px-5 py-5 md:px-6">
      <h3 className="mb-1 text-base font-bold text-text">
        {t('profile.tabs.integrations')}
      </h3>
      <p className="mb-4 text-sm text-text-weaker">
        {t('integrationsSettings.description')}
      </p>
      <ul className="flex flex-col">
        <li className="flex flex-wrap items-center gap-4">
          <span className="grid size-10 shrink-0 place-items-center rounded-button bg-surface-raised">
            <Icon icon="linkedin" color="accent" aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1 basis-48">
            <h4 className="text-sm font-semibold text-text">
              {t('integrationsSettings.linkedin.name')}
            </h4>
            <p className="mt-1 text-xs leading-snug text-text-weaker">
              {t('integrationsSettings.linkedin.description')}
            </p>
          </div>
          <Badge color="neutral" className="h-auto min-h-6 text-center">
            {t('integrationsSettings.comingSoon')}
          </Badge>
        </li>
      </ul>
    </section>
  );
}
