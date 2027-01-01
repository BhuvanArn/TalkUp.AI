import { type SharedNote, getSharedNote } from '@/services/notes/share';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { SharedNotePage } from './shared-note';

let hash = 'token';
vi.mock('@tanstack/react-router', () => ({
  createFileRoute: () => () => ({}),
  useLocation: ({ select }: { select: (l: { hash: string }) => string }) =>
    select({ hash }),
  Link: ({ children, to, ...rest }: { children: ReactNode; to: string }) => (
    <a href={to} {...rest}>
      {children}
    </a>
  ),
}));
vi.mock('@/services/notes/share', () => ({ getSharedNote: vi.fn() }));
vi.mock('@/components/molecules/theme-toggle', () => ({ default: () => null }));

const note: SharedNote = {
  title: 'Questions <b>Qonto</b>',
  content: '<h2>Le poste</h2><p style="color: #000">PostgreSQL</p>',
  updated_at: '2026-12-01T10:00:00Z',
};

const open = () =>
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retryDelay: 0 } } })
      }
    >
      <SharedNotePage />
    </QueryClientProvider>,
  );

describe('shared note page (#377)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    hash = 'token';
    vi.mocked(getSharedNote).mockResolvedValue(note);
  });

  it('shows the note behind the link, and says where it comes from', async () => {
    open();

    // The title is text, not HTML.
    expect(
      await screen.findByRole('heading', { level: 1, name: note.title }),
    ).toBeVisible();
    expect(getSharedNote).toHaveBeenCalledWith('token');
    expect(screen.getByRole('heading', { name: 'Le poste' })).toBeVisible();
    expect(screen.getByText('PostgreSQL')).not.toHaveAttribute('style');
    expect(
      screen.getByText(/written by someone who uses TalkUp/),
    ).toBeVisible();
    expect(
      screen.getByRole('link', { name: 'Report this note' }),
    ).toHaveAttribute('href', expect.stringMatching(/^mailto:/));
    expect(document.querySelector('meta[name="robots"]')).toHaveAttribute(
      'content',
      expect.stringContaining('noindex'),
    );
  });

  it('says that a note is empty', async () => {
    vi.mocked(getSharedNote).mockResolvedValue({ ...note, content: '<p></p>' });
    open();

    expect(await screen.findByText(/empty for now/)).toBeVisible();
  });

  it('says that the note is no longer shared, with nothing to try again', async () => {
    vi.mocked(getSharedNote).mockResolvedValue(null);
    open();

    expect(await screen.findByRole('alert')).toHaveTextContent(
      /no longer shared/,
    );
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
    expect(screen.getByRole('link', { name: 'Discover TalkUp' })).toBeVisible();
  });

  it('offers to try again when the note could not be loaded', async () => {
    vi.mocked(getSharedNote).mockRejectedValue(new Error('offline'));
    open();

    const retry = await screen.findByRole('button', { name: 'Try again' });
    vi.mocked(getSharedNote).mockResolvedValue(note);
    retry.focus();
    fireEvent.click(retry);
    expect(screen.getByRole('main')).toHaveFocus();

    expect(await screen.findByText('PostgreSQL')).toBeVisible();
  });
});
