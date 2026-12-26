import { Button } from '@/components/atoms/button';
import LanguageSwitcher from '@/components/molecules/language-switcher';
import Logo from '@/components/molecules/logo';
import ThemeToggle from '@/components/molecules/theme-toggle';
import { CONTACT_EMAIL } from '@/components/organisms/landing-nav/landing-links';
import { useLocale } from '@/hooks/i18n/useLocale';
import { type SharedNote, getSharedNote } from '@/services/notes/share';
import { isSharedNoteBlank, sharedNoteHtml } from '@/utils/sharedNoteHtml';
import { useQuery } from '@tanstack/react-query';
import { Link, createFileRoute, useLocation } from '@tanstack/react-router';
import { type ReactNode, useMemo, useRef } from 'react';
import { useTranslation } from 'react-i18next';

export const Route = createFileRoute('/shared-note')({
  component: SharedNotePage,
});

/**
 * A note someone shared by its link, for a reader who may not know TalkUp:
 * the note first, then who wrote it and what TalkUp is.
 */
export function SharedNotePage() {
  const { t } = useTranslation('app');
  const mainRef = useRef<HTMLElement>(null);
  const token = useLocation({ select: ({ hash }) => hash });
  const note = useQuery({
    queryKey: ['shared-note', token],
    queryFn: () => getSharedNote(token),
    retry: 1,
  });

  return (
    <div className="mx-auto flex min-h-screen w-full max-w-3xl flex-col px-4 sm:px-8">
      {/* Read by the person who has the link, not found by a search. */}
      <meta name="robots" content="noindex, nofollow" />
      <header className="flex items-center justify-between gap-4 py-4">
        <Link
          to="/"
          aria-label={t('notes.sharedPage.home')}
          className="focus-ring rounded-sm"
        >
          <Logo variant="line" color="primary" />
        </Link>
        <div className="flex items-center gap-2">
          <div className="max-sm:hidden">
            <ThemeToggle />
          </div>
          <LanguageSwitcher />
        </div>
      </header>
      <main
        ref={mainRef}
        tabIndex={-1}
        className="flex flex-1 flex-col gap-10 py-6 focus:outline-none"
      >
        {note.isPending ? (
          <p className="text-body-l text-text-weak" role="status">
            {t('notes.editor.loading')}
          </p>
        ) : note.data === undefined ? (
          <Message
            title={t('notes.sharedPage.error.title')}
            description={t('notes.sharedPage.error.description')}
          >
            <Button
              color="accent"
              onClick={() => {
                // The button goes away while it loads: keep the focus here.
                mainRef.current?.focus();
                void note.refetch();
              }}
            >
              {t('sharing.retry')}
            </Button>
          </Message>
        ) : note.data === null ? (
          <Message
            title={t('notes.sharedPage.gone.title')}
            description={t('notes.sharedPage.gone.description')}
          />
        ) : (
          <NoteToRead note={note.data} />
        )}
        <Invitation />
      </main>
    </div>
  );
}

function NoteToRead({ note }: { note: SharedNote }) {
  const { t } = useTranslation('app');
  const { intlLocale } = useLocale();
  const html = useMemo(() => sharedNoteHtml(note.content), [note.content]);
  const report = `mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent(
    t('notes.sharedPage.reportSubject'),
  )}&body=${encodeURIComponent(window.location.href)}`;

  return (
    <>
      <article className="flex min-w-0 flex-col gap-6">
        <div className="flex flex-col gap-2">
          <p className="text-body-m text-text-weak">
            {t('notes.sharedPage.badge')}
          </p>
          <h1 className="text-h3 sm:text-h2 text-text break-words">
            {note.title}
          </h1>
          <p className="text-body-m text-text-weak">
            {t('notes.sharedPage.updated', {
              date: new Date(note.updated_at).toLocaleString(intlLocale, {
                dateStyle: 'long',
                timeStyle: 'short',
              }),
            })}
          </p>
        </div>
        {isSharedNoteBlank(html) ? (
          <p className="text-body-l text-text-weak">
            {t('notes.sharedPage.empty')}
          </p>
        ) : (
          <div
            className="rich-editor-prose text-text break-words"
            dangerouslySetInnerHTML={{ __html: html }}
          />
        )}
      </article>
      <p className="text-body-s text-text-weak">
        {t('notes.sharedPage.writtenBy')}{' '}
        <a
          href={report}
          className="hover:text-text focus-ring rounded-sm underline"
        >
          {t('notes.sharedPage.report')}
        </a>
      </p>
    </>
  );
}

function Message({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-start gap-4" role="alert">
      <h1 className="text-h4 text-text">{title}</h1>
      <p className="text-body-l text-text-weak">{description}</p>
      {children}
    </div>
  );
}

function Invitation() {
  const { t } = useTranslation('app');
  return (
    <aside className="border-border mt-auto flex flex-wrap items-center justify-between gap-4 border-t pt-6">
      <div className="flex max-w-md flex-col gap-1">
        <p className="text-body-m text-text font-semibold">
          {t('notes.sharedPage.invite.title')}
        </p>
        <p className="text-body-m text-text-weak">
          {t('notes.sharedPage.invite.description')}
        </p>
      </div>
      <Button asChild variant="outlined" color="neutral">
        <Link to="/">{t('notes.sharedPage.invite.cta')}</Link>
      </Button>
    </aside>
  );
}
