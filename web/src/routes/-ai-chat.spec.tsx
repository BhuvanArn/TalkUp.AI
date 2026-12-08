import useTaliStore from '@/stores/useTaliStore';
import { act, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { Route } from './ai-chat';

vi.mock('@tanstack/react-router', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@tanstack/react-router')>()),
  createFileRoute: () => (opts: unknown) => ({ options: opts }),
}));

vi.mock('@/utils/auth.guards', () => ({
  createAuthGuard: vi.fn(() => () => Promise.resolve()),
}));

const AiChatPage = (Route as unknown as { options: { component: () => null } })
  .options.component;

describe('/ai-chat', () => {
  afterEach(() => {
    act(() => useTaliStore.setState({ isOpen: false }));
  });

  it('opens Tali for old links and says where to find it', async () => {
    // The route component is code-split: it renders once its chunk loads.
    render(<AiChatPage />);
    expect(
      await screen.findByRole('heading', {
        name: 'Tali, your interview coach',
      }),
    ).toBeInTheDocument();
    // Its effect may run after the first paint of the lazy component.
    await waitFor(() => expect(useTaliStore.getState().isOpen).toBe(true));
    expect(
      screen.getByText(/at the top of the navigation/),
    ).toBeInTheDocument();
  });
});
