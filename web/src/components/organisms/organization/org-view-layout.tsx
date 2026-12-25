import { Avatar } from '@/components/atoms/avatar';
import { useGetMyOrganization } from '@/hooks/organization/useServices';
import { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

/** Up to two initials from the org name, e.g. "Acme Corp" -> "AC". */
const orgInitials = (name: string) =>
  name
    .split(/[.\s_-]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join('') || '?';

/**
 * Shared shell for the organization-view sub-routes (members / invites /
 * settings). Owns the org fetch, the loading / not-affiliated states, and the
 * restrained org-view chrome (a token-based header strip that echoes the
 * shifted sidebar surface). Each sub-route renders its panel as children; the
 * `['organization', ...]` query cache is shared, so re-fetching per route is
 * effectively free.
 */
export function OrgViewLayout({ children }: { children: ReactNode }) {
  const { t } = useTranslation('settings');
  const { data: org, isLoading, isError } = useGetMyOrganization();

  if (isLoading) {
    return (
      <div className="mx-auto max-w-7xl px-6 py-10">
        <h1 className="sr-only">{t('organization.label')}</h1>
        <p className="text-body-m text-text-weaker">
          {t('orgViewLayout.loading')}
        </p>
      </div>
    );
  }

  // A failed fetch is not the same as having no org — an affiliated manager
  // hitting a transient error must not be told they're unaffiliated.
  if (isError) {
    return (
      <div className="mx-auto max-w-7xl px-6 py-10">
        <h1 className="sr-only">{t('organization.label')}</h1>
        <p className="text-body-m text-error">{t('orgViewLayout.loadError')}</p>
      </div>
    );
  }

  if (!org) {
    return (
      <div className="mx-auto max-w-7xl px-6 py-10">
        <h1 className="sr-only">{t('organization.label')}</h1>
        <p className="text-body-m text-text-weaker">
          {t('orgViewLayout.notAffiliated')}
        </p>
      </div>
    );
  }

  return (
    <div className="min-h-full">
      <div className="mx-auto flex max-w-7xl flex-col gap-8 px-6 py-10">
        <header className="flex items-center gap-3 border-b border-border pb-4">
          <Avatar
            src={org.profile_picture ?? undefined}
            alt={t('organization.logoAlt', { name: org.organization_name })}
            fallback={orgInitials(org.organization_name)}
            size="md"
            className="shrink-0 border border-border bg-accent-weak text-accent"
          />
          <div className="flex flex-col">
            <span className="text-label-s text-text-weaker">
              {t('organization.label')}
            </span>
            <h1 className="text-h3 text-text">{org.organization_name}</h1>
          </div>
        </header>
        {children}
      </div>
    </div>
  );
}

export default OrgViewLayout;
