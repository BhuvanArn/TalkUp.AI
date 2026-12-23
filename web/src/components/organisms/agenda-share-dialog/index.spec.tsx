import {
  createAgendaFeed,
  deleteAgendaFeed,
  getAgendaFeed,
} from '@/services/agenda/http';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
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
      screen.getByRole('heading', { name: 'Share my agenda' }),
    ).toHaveFocus();
  });

  it('offers the three calendars, and says none has read the link', async () => {
    open();

    const names = (await screen.findAllByRole('link')).map(
      (link) => link.textContent,
    );
    expect(names).toEqual([
      expect.stringContaining('Google Calendar'),
      'Apple Calendar',
      'Outlook',
    ]);
    expect(screen.getByText(/No calendar has read this link/)).toBeVisible();
  });

  it('says when a calendar last read the link', async () => {
    vi.mocked(getAgendaFeed).mockResolvedValue({
      ...feed,
      last_read_at: new Date(Date.now() - 2 * 3600_000).toISOString(),
    });
    open();

    expect(
      await screen.findByText(/Last read by a calendar about 2 hours ago\./),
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
  });

  it('asks before stopping, then goes back to no link', async () => {
    open();

    fireEvent.click(await button('Stop sharing'));
    expect(deleteAgendaFeed).not.toHaveBeenCalled();
    fireEvent.click(await button('Stop sharing'));

    expect(await button('Create the link')).toBeInTheDocument();
    expect(deleteAgendaFeed).toHaveBeenCalledOnce();
  });

  it('keeps the link and says so when stopping fails', async () => {
    vi.mocked(deleteAgendaFeed).mockRejectedValue(new Error('500'));
    open();

    fireEvent.click(await button('Stop sharing'));
    fireEvent.click(await button('Stop sharing'));

    await waitFor(() =>
      expect(screen.getByRole('alert')).toHaveTextContent('That didn’t work.'),
    );
    expect((await linkField()).value).toMatch(/first\.ics$/);
  });

  it('copies the link and says it', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });
    open();

    fireEvent.click(await button('Copy'));

    expect(await screen.findByText('Link copied.')).toBeInTheDocument();
    expect(writeText).toHaveBeenCalledWith((await linkField()).value);
    vi.unstubAllGlobals();
  });

  it('offers to try again when the link cannot be read', async () => {
    vi.mocked(getAgendaFeed).mockRejectedValueOnce(new Error('500'));
    open();

    fireEvent.click(await button('Try again'));

    expect(await linkField()).toBeInTheDocument();
  });

  it('closes on Escape', async () => {
    open();

    fireEvent.keyDown(document, { key: 'Escape' });

    expect(onClose).toHaveBeenCalledOnce();
  });
});
