import { Icon } from '@/components/atoms/icon';
import {
  type AppVersion,
  appVersionClipboardText,
  getAppVersion,
} from '@/config/app-version';
import { useLocale } from '@/hooks/i18n/useLocale';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

// How long the line says the version was copied (or could not be).
const FEEDBACK_MS = 2000;

type CopyState = 'idle' | 'copied' | 'failed';

interface AppVersionItemProps {
  /** Injected in tests; the build's version otherwise */
  version?: AppVersion;
}

/**
 * Last line of the account menu: the commit and build date of the running app
 * (issue 283), so a beta tester can say which version they saw a problem on. A
 * click copies a language-independent line (full SHA + ISO time) and the line
 * says "Version copied" for two seconds, announced to screen readers.
 */
export const AppVersionItem = ({
  version = getAppVersion(),
}: AppVersionItemProps) => {
  const { t } = useTranslation('app');
  const { intlLocale } = useLocale();
  const [state, setState] = useState<CopyState>('idle');

  useEffect(() => {
    if (state === 'idle') return;
    const timer = window.setTimeout(() => setState('idle'), FEEDBACK_MS);
    return () => window.clearTimeout(timer);
  }, [state]);

  const commit = version.shortCommit ?? t('userMenu.version.unknown');
  const label = version.builtAt
    ? t('userMenu.version.labelWithDate', {
        commit,
        date: version.builtAt.toLocaleDateString(intlLocale, {
          day: 'numeric',
          month: 'short',
          year: 'numeric',
        }),
      })
    : t('userMenu.version.label', { commit });

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(appVersionClipboardText(version));
      setState('copied');
    } catch {
      // Clipboard refused (permissions, insecure context): the SHA stays
      // readable on the line, the tester can still type it.
      setState('failed');
    }
  };

  const feedback =
    state === 'copied'
      ? t('userMenu.version.copied')
      : state === 'failed'
        ? t('userMenu.version.copyFailed')
        : '';

  return (
    <button
      type="button"
      role="menuitem"
      data-testid="app-version"
      title={t('userMenu.version.copy')}
      className="group flex min-h-8 w-full items-center justify-between gap-2 rounded-lg py-1.5 pl-3 pr-2 text-left text-body-s tabular-nums text-text-weakest transition-colors hover:bg-surface-sidebar-hover hover:text-text-weak focus-ring cursor-pointer"
      onClick={copy}
    >
      <span className="whitespace-nowrap" aria-hidden={state !== 'idle'}>
        {state === 'idle' ? label : feedback}
      </span>
      {/* The action, for assistive tech; the feedback is announced once. */}
      <span className="sr-only">
        {state === 'idle' && t('userMenu.version.copy')}
      </span>
      <span aria-live="polite" className="sr-only">
        {feedback}
      </span>
      <Icon
        icon={state === 'copied' ? 'copied' : 'copy'}
        size="sm"
        color="inherit"
        aria-hidden
        className={
          state === 'copied'
            ? 'shrink-0'
            : 'shrink-0 opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100'
        }
      />
    </button>
  );
};
