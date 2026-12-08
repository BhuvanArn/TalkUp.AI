import useTaliStore from '@/stores/useTaliStore';
import { createAuthGuard } from '@/utils/auth.guards';
import { createFileRoute } from '@tanstack/react-router';
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';

/**
 * @route /ai-chat
 * @description Kept for old links to Tali, the interview coach: it opens Tali's
 * panel and says where to find it. The panel itself is mounted app-wide from
 * the root layout (issue 197) and opens from "Ask Tali" in the nav (backlog G1).
 */
export const Route = createFileRoute('/ai-chat')({
  beforeLoad: createAuthGuard('/ai-chat'),
  component: AiChatPage,
});

function AiChatPage() {
  const { t } = useTranslation('app');
  const openTali = useTaliStore((s) => s.open);

  useEffect(() => {
    openTali();
  }, [openTali]);

  return (
    <div className="relative min-h-screen bg-surface flex items-center justify-center">
      <div className="text-center max-w-md px-6">
        <h1 className="text-2xl font-extrabold text-text mb-2">
          {t('chat.page.title')}
        </h1>
        <p className="text-sm text-text-weaker">{t('chat.page.description')}</p>
      </div>
    </div>
  );
}
