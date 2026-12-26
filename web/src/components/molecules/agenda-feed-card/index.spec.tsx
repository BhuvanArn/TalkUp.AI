import { getAgendaFeed } from '@/services/agenda/http';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import AgendaFeedCard from './index';

vi.mock('@/services/agenda/http', () => ({
  getAgendaFeed: vi.fn(),
  createAgendaFeed: vi.fn(),
  deleteAgendaFeed: vi.fn(),
}));

const onOpen = vi.fn();
const show = () =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <AgendaFeedCard onOpen={onOpen} />
    </QueryClientProvider>,
  );

describe('AgendaFeedCard (#363)', () => {
  it('offers to add the agenda, and leads to the link', async () => {
    vi.mocked(getAgendaFeed).mockResolvedValue(null);
    show();

    fireEvent.click(
      await screen.findByRole('button', { name: 'Add to my calendar' }),
    );

    expect(onOpen).toHaveBeenCalledOnce();
  });

  it('offers to manage the link once there is one', async () => {
    vi.mocked(getAgendaFeed).mockResolvedValue({
      token: 'first',
      last_read_at: null,
    });
    show();

    expect(
      await screen.findByRole('button', { name: 'Manage the link' }),
    ).toBeVisible();
  });
});
