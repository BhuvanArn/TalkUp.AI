import { Illustration } from '@/components/atoms/illustration';
import type { ParseKeys } from 'i18next';
import { useTranslation } from 'react-i18next';

const BENEFITS: { titleKey: ParseKeys<'auth'>; bodyKey: ParseKeys<'auth'> }[] =
  [
    {
      titleKey: 'benefitsPanel.match.title',
      bodyKey: 'benefitsPanel.match.body',
    },
    {
      titleKey: 'benefitsPanel.path.title',
      bodyKey: 'benefitsPanel.path.body',
    },
    {
      titleKey: 'benefitsPanel.interview.title',
      bodyKey: 'benefitsPanel.interview.body',
    },
  ];

/**
 * Side panel of the auth pages (Figma A1/A2): the chat-bubbles drawing above
 * what TalkUp does. Facts only: the invented reviews it used to show are gone
 * (issue #188), so a quote comes back only if it is real and consented. Text
 * uses `on-accent`, so the panel reads in both themes (white on blue, navy on
 * pastel blue).
 */
const AuthBenefitsPanel = () => {
  const { t } = useTranslation('auth');

  return (
    <div className="hidden items-center justify-center bg-accent px-4 py-12 text-on-accent md:flex">
      <div className="flex w-full flex-col items-center gap-4 text-center">
        <Illustration name="bubbles" size={160} />
        <h2 className="text-h2 text-balance">{t('benefitsPanel.title')}</h2>
        <p className="text-body-l">{t('benefitsPanel.lead')}</p>
        <ul className="mt-4 w-full max-w-[420px] divide-y divide-on-accent/20 rounded-card border border-on-accent/30 bg-accent-hover/50 px-4 py-1 text-left">
          {BENEFITS.map(({ titleKey, bodyKey }) => (
            <li key={titleKey} className="py-3">
              <p className="text-body-l font-semibold">{t(titleKey)}</p>
              <p className="text-body-m">{t(bodyKey)}</p>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
};

export default AuthBenefitsPanel;
