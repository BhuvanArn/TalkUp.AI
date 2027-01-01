import { Icon } from '@/components/atoms/icon';
import AuthBenefitsPanel from '@/components/molecules/auth-benefits-panel';
import Logo from '@/components/molecules/logo';
import { Link } from '@tanstack/react-router';
import { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

interface AuthPageShellProps {
  children: ReactNode;
}

const AuthPageShell = ({ children }: AuthPageShellProps) => {
  const { t } = useTranslation('auth');

  return (
    // Split layout of every auth page (Figma A1/A2): form column + benefits
    // panel. The panel hides itself below md (768px); the columns split the
    // width evenly up to lg, then the panel takes its 512px column.
    <div className="grid min-h-screen md:grid-cols-2 lg:grid-cols-[minmax(0,1fr)_512px]">
      <main className="relative flex flex-col items-center justify-center w-full min-h-screen px-4 pt-20 pb-8 gap-8">
        <Link
          to="/"
          className="absolute top-6 left-6 inline-flex items-center gap-1 text-body-m text-text-weak hover:text-accent transition-colors"
        >
          <Icon icon="arrow-left" size="sm" aria-hidden focusable={false} />
          {t('pageShell.backToHome')}
        </Link>
        <Link to="/" aria-label={t('pageShell.homeLink')}>
          <Logo variant="line" color="primary" />
        </Link>
        {children}
      </main>
      <AuthBenefitsPanel />
    </div>
  );
};

export default AuthPageShell;
