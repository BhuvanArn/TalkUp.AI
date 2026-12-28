import {
  createAgendaFeed,
  deleteAgendaFeed,
  getAgendaFeed,
} from '@/services/agenda/http';
import {
  QueryClient,
  QueryClientProvider,
  onlineManager,
} from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import AgendaShareDialog from './index';

vi.mock('@/services/agenda/http', () => ({
  getAgendaFeed: vi.fn(),
  createAgendaFeed: vi.fn(),
  deleteAgendaFeed: vi.fn(),
}));

const feed = { token: 'first', last_read_at: null };
const onClose = vi.fn();

const open = () =>
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <AgendaShareDialog onClose={onClose} />
    </QueryClientProvider>,
  );
const button = (name: string) => screen.findByRole('button', { name });
const linkField = () =>
  screen.findByRole<HTMLInputElement>('textbox', { name: 'Private link' });

describe('AgendaShareDialog (#363)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getAgendaFeed).mockResolvedValue(feed);
    vi.mocked(createAgendaFeed).mockResolvedValue({ ...feed, token: 'second' });
    vi.mocked(deleteAgendaFeed).mockResolvedValue();
  });

  it('says what the link shows before creating it', async () => {
    vi.mocked(getAgendaFeed).mockResolvedValue(null);
    open();

    const create = await button('Create the link');
    expect(screen.getByText(/^Visible: title, time/)).toBeInTheDocument();
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
    expect(createAgendaFeed).not.toHaveBeenCalled();

    fireEvent.click(create);

    expect((await linkField()).value).toMatch(/calendar\/second\.ics$/);
    // The button is gone: the focus must not fall back to the page.
    expect(
      screen.getByRole('heading', { name: 'Add to my calendar' }),
    ).toHaveFocus();
  });

  it('offers the three calendars, and says the link was never opened', async () => {
    open();

    const names = (await screen.findAllByRole('link')).map(
      (link) => link.textContent,
    );
    expect(names).toEqual([
      expect.stringContaining('Google Calendar'),
      'Apple Calendar',
      'Outlook',
    ]);
    expect(screen.getByText(/This link has not been opened yet/)).toBeVisible();
  });

  it('says when the link was last opened', async () => {
    vi.mocked(getAgendaFeed).mockResolvedValue({
      ...feed,
      last_read_at: new Date(Date.now() - 2 * 3600_000).toISOString(),
    });
    open();

    expect(
      await screen.findByText(/Link last opened about 2 hours ago\./),
    ).toBeVisible();
  });

  it('asks before changing the link, then shows the new one', async () => {
    open();

    fireEvent.click(await button('Change the link'));
    expect(createAgendaFeed).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toHaveTextContent(
      'The old link will stop working at once.',
    );
    expect(await button('Keep the link')).toHaveFocus();
    fireEvent.click(await button('Change the link'));

    await waitFor(async () =>
      expect((await linkField()).value).toMatch(/second\.ics$/),
    );
    expect(createAgendaFeed).toHaveBeenCalledWith(true);
    expect(
      screen.getByRole('heading', { name: 'Add to my calendar' }),
    ).toHaveFocus();
  });

  it('shows the new link when the change was done but its answer lost', async () => {
    vi.mocked(createAgendaFeed).mockRejectedValue(new Error('network'));
    open();

    fireEvent.click(await button('Change the link'));
    vi.mocked(getAgendaFeed).mockResolvedValue({ ...feed, token: 'second' });
    fireEvent.click(await button('Change the link'));

    await waitFor(async () =>
      expect((await linkField()).value).toMatch(/second\.ics$/),
    );
    // It did work: neither the error nor the question stays.
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(
      screen.getByRole('heading', { name: 'Add to my calendar' }),
    ).toHaveFocus();
  });

  it('says that a second try failed, whatever the read in between finds', async () => {
    vi.mocked(createAgendaFeed).mockRejectedValue(new Error('network'));
    open();
    fireEvent.click(await button('Change the link'));

    // The first change was done, its answer lost, and the read is slow.
    let found = (_: typeof feed) => {};
    vi.mocked(getAgendaFeed).mockReturnValueOnce(
      new Promise((resolve) => (found = resolve)),
    );
    fireEvent.click(await button('Change the link'));
    await screen.findByText(/That didn’t work/);

    let fail = (_: Error) => {};
    vi.mocked(createAgendaFeed).mockReturnValueOnce(
      new Promise((_, reject) => (fail = reject)),
    );
    fireEvent.click(await button('Change the link'));
    await waitFor(() => expect(createAgendaFeed).toHaveBeenCalledTimes(2));
    found({ ...feed, token: 'second' });
    await Promise.resolve();
    expect((await linkField()).value).toMatch(/first\.ics$/);

    fail(new Error('500'));
    expect(await screen.findByText(/That didn’t work/)).toBeInTheDocument();
  });

  it('shows that the link is gone when only the answer was lost', async () => {
    vi.mocked(deleteAgendaFeed).mockRejectedValue(new Error('network'));
    open();

    fireEvent.click(await button('Delete the link'));
    vi.mocked(getAgendaFeed).mockResolvedValue(null);
    fireEvent.click(await button('Delete the link'));

    expect(await button('Create the link')).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { name: 'Add to my calendar' }),
    ).toHaveFocus();
  });

  it('says at once that a change failed when offline', async () => {
    vi.mocked(deleteAgendaFeed).mockRejectedValue(new Error('network'));
    open();
    fireEvent.click(await button('Delete the link'));

    onlineManager.setOnline(false);
    try {
      fireEvent.click(await button('Delete the link'));

      expect(await screen.findByText(/That didn’t work/)).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Close' })).toBeEnabled();
    } finally {
      onlineManager.setOnline(true);
    }
  });

  it('forgets a failed change once the link is deleted', async () => {
    vi.mocked(createAgendaFeed).mockRejectedValue(new Error('500'));
    open();

    fireEvent.click(await button('Change the link'));
    fireEvent.click(await button('Change the link'));
    await screen.findByText(/That didn’t work/);
    fireEvent.click(await button('Keep the link'));
    fireEvent.click(await button('Delete the link'));
    fireEvent.click(await button('Delete the link'));

    expect(await button('Create the link')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('says that creating the link failed', async () => {
    vi.mocked(getAgendaFeed).mockResolvedValue(null);
    vi.mocked(createAgendaFeed).mockRejectedValue(new Error('500'));
    open();

    fireEvent.click(await button('Create the link'));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'That didn’t work.',
    );
    // Asked without replacing: a link made elsewhere is kept.
    expect(createAgendaFeed).toHaveBeenCalledWith(false);
    expect(await button('Create the link')).toBeEnabled();
  });

  it('stays open while the link changes', async () => {
    let finish = () => {};
    vi.mocked(deleteAgendaFeed).mockReturnValue(
      new Promise((resolve) => (finish = resolve)),
    );
    open();
    fireEvent.click(await button('Delete the link'));
    fireEvent.click(await button('Delete the link'));

    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Close' })).toBeDisabled(),
    );
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).not.toHaveBeenCalled();

    finish();
    await button('Create the link');
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('asks before deleting, then goes back to no link', async () => {
    open();

    fireEvent.click(await button('Delete the link'));
    expect(deleteAgendaFeed).not.toHaveBeenCalled();
    fireEvent.click(await button('Delete the link'));

    expect(await button('Create the link')).toBeInTheDocument();
    expect(deleteAgendaFeed).toHaveBeenCalledOnce();
  });

  it('keeps the link and says so when deleting fails', async () => {
    vi.mocked(deleteAgendaFeed).mockRejectedValue(new Error('500'));
    open();

    fireEvent.click(await button('Delete the link'));
    fireEvent.click(await button('Delete the link'));

    await waitFor(() =>
      expect(screen.getByRole('alert')).toHaveTextContent('That didn’t work.'),
    );
    expect((await linkField()).value).toMatch(/first\.ics$/);
    expect(await button('Delete the link')).toHaveFocus();
  });

  it('copies the link and says it', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });
    open();

    fireEvent.click(await button('Copy'));

    expect(await screen.findByText('Link copied.')).toBeInTheDocument();
    expect(writeText).toHaveBeenCalledWith((await linkField()).value);
    expect(screen.getByText(/Keep this link to yourself/)).toBeInTheDocument();
    vi.unstubAllGlobals();
  });

  it('offers to try again when the link cannot be read', async () => {
    vi.mocked(getAgendaFeed).mockRejectedValueOnce(new Error('500'));
    open();

    fireEvent.click(await button('Try again'));

    expect(
      screen.getByRole('heading', { name: 'Add to my calendar' }),
    ).toHaveFocus();
    expect(await linkField()).toBeInTheDocument();
  });

  it('closes on Escape', async () => {
    open();

    fireEvent.keyDown(document, { key: 'Escape' });

    expect(onClose).toHaveBeenCalledOnce();
  });
});
