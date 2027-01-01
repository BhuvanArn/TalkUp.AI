import {
  createNoteShare,
  deleteNoteShare,
  getNoteShare,
} from '@/services/notes/share';
import { copyRichText } from '@/utils/clipboard';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import NoteShareDialog from './index';

vi.mock('@/services/notes/share', async (original) => ({
  ...(await original<typeof import('@/services/notes/share')>()),
  getNoteShare: vi.fn(),
  createNoteShare: vi.fn(),
  deleteNoteShare: vi.fn(),
}));
vi.mock('@/utils/clipboard', () => ({ copyRichText: vi.fn() }));

const onClose = vi.fn();
const copy = { html: '<h1>Qonto</h1>', text: 'Qonto' };

const open = () =>
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <NoteShareDialog
        noteId="n1"
        title="Qonto"
        getCopy={() => copy}
        onClose={onClose}
      />
    </QueryClientProvider>,
  );
const button = (name: string) => screen.findByRole('button', { name });
const linkField = () =>
  screen.findByRole<HTMLInputElement>('textbox', { name: 'Link to the note' });

describe('NoteShareDialog (#377)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getNoteShare).mockResolvedValue({ token: 'first' });
    vi.mocked(createNoteShare).mockResolvedValue({ token: 'second' });
    vi.mocked(deleteNoteShare).mockResolvedValue();
    vi.mocked(copyRichText).mockResolvedValue();
  });
  afterEach(() => {
    Reflect.deleteProperty(navigator, 'share');
  });

  it('says who can read the note before the link exists', async () => {
    vi.mocked(getNoteShare).mockResolvedValue(null);
    open();

    const create = await button('Create the link');
    expect(screen.getByText(/^Anyone who has this link/)).toHaveTextContent(
      /without an account.*next changes.*name is not shown/,
    );
    expect(createNoteShare).not.toHaveBeenCalled();

    fireEvent.click(create);

    expect((await linkField()).value).toMatch(/\/shared-note#second$/);
    expect(createNoteShare).toHaveBeenCalledWith('n1');
    // The button is gone: the focus must not fall back to the page.
    expect(screen.getByRole('heading', { level: 2 })).toHaveFocus();
  });

  it('opens the shared page, and leaves the link to copy without native sharing', async () => {
    open();

    const link = await screen.findByRole('link', {
      name: 'See the shared page',
    });
    expect(link).toHaveAttribute('href', (await linkField()).value);
    expect(screen.queryByRole('button', { name: 'Send…' })).toBeNull();
  });

  it('sends the link with the menu of the phone when there is one', async () => {
    // Closing that menu rejects: nothing to say about it.
    const share = vi.fn().mockRejectedValue(new DOMException('', 'AbortError'));
    Object.defineProperty(navigator, 'share', {
      value: share,
      configurable: true,
    });
    open();

    fireEvent.click(await button('Send…'));

    expect(share).toHaveBeenCalledWith({
      title: 'Qonto',
      url: (await linkField()).value,
    });
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('still says who can read the note once the link is copied', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });
    open();

    fireEvent.click(await screen.findByRole('button', { name: 'Copy' }));

    expect(await screen.findByText('Link copied.')).toBeInTheDocument();
    expect(writeText).toHaveBeenCalledWith((await linkField()).value);
    expect(
      screen.getByText(/^Anyone who has this link can read the note/),
    ).toBeInTheDocument();
    vi.unstubAllGlobals();
  });

  it('asks before stopping, then goes back to no link', async () => {
    open();

    fireEvent.click(await button('Stop sharing'));
    expect(screen.getByRole('alert')).toHaveTextContent(/stop working at once/);
    expect(deleteNoteShare).not.toHaveBeenCalled();

    fireEvent.click(await button('Stop sharing'));

    expect(await button('Create the link')).toBeVisible();
    expect(deleteNoteShare).toHaveBeenCalledWith('n1');
  });

  it('forgets a creation whose answer was lost once sharing stops', async () => {
    // Created on the server: the read asked by the failure finds the link.
    vi.mocked(getNoteShare)
      .mockResolvedValueOnce(null)
      .mockResolvedValue({ token: 'first' });
    vi.mocked(createNoteShare).mockRejectedValue(new Error('timeout'));
    open();

    fireEvent.click(await button('Create the link'));
    fireEvent.click(await button('Stop sharing'));
    fireEvent.click(await button('Stop sharing'));

    expect(await button('Create the link')).toBeVisible();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('copies the note, shared or not, and says it', async () => {
    vi.mocked(getNoteShare).mockResolvedValue(null);
    open();

    fireEvent.click(await button('Copy the note'));

    expect(await screen.findByText(/^Note copied/)).toBeVisible();
    expect(copyRichText).toHaveBeenCalledWith(copy);
  });

  it('says that the copy failed', async () => {
    vi.mocked(copyRichText).mockRejectedValue(new Error('denied'));
    open();

    fireEvent.click(await button('Copy the note'));

    expect(await screen.findByText(/^Copying didn’t work/)).toBeVisible();
  });

  it('still copies when the link cannot be read', async () => {
    vi.mocked(getNoteShare).mockRejectedValue(new Error('offline'));
    open();

    expect(await screen.findByRole('alert')).toHaveTextContent(
      /That didn’t work/,
    );
    fireEvent.click(await button('Copy the note'));
    await waitFor(() => expect(copyRichText).toHaveBeenCalled());
  });
});
