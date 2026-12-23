import useNewsBannerStore from '@/stores/useNewsBannerStore';
import { act, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { NewsBanner } from './NewsBanner';

const { navigate, view } = vi.hoisted(() => ({
  navigate: vi.fn(),
  view: { contextType: 'root', pathname: '/applications' },
}));
vi.mock('@tanstack/react-router', () => ({
  useNavigate: () => navigate,
  useRouterState: ({ select }: any) =>
    select({ location: { pathname: view.pathname } }),
}));
vi.mock('@/contexts/NavigationContext', () => ({ useNavigation: () => view }));

const title = 'No link for the offer? Add it anyway';

describe('NewsBanner', () => {
  beforeEach(() => {
    navigate.mockClear();
    view.contextType = 'root';
    view.pathname = '/applications';
    useNewsBannerStore.setState({ seen: null });
  });

  it('opens what it talks about, then does not come back', async () => {
    const user = userEvent.setup();
    const { unmount } = render(<NewsBanner />);
    await user.click(screen.getByRole('button', { name: 'Try it' }));
    expect(navigate).toHaveBeenCalledWith({
      to: '/cv-analysis',
      search: { offer: 'text' },
    });
    expect(screen.queryByText(title)).toBeNull();
    unmount();
    render(<NewsBanner />);
    expect(screen.queryByText(title)).toBeNull();
  });

  it('stays closed once closed, on this device, until another news', async () => {
    const user = userEvent.setup();
    const { rerender } = render(<NewsBanner />);
    await user.click(
      screen.getByRole('button', { name: 'Dismiss notification' }),
    );
    expect(screen.queryByText(title)).toBeNull();
    expect(navigate).not.toHaveBeenCalled();
    expect(localStorage.getItem('talkup.newsBanner')).toContain(
      'offer-as-text',
    );

    act(() => useNewsBannerStore.setState({ seen: 'an-older-news' }));
    rerender(<NewsBanner />);
    expect(screen.getByText(title)).toBeInTheDocument();
  });

  it('reads back after a reload what was closed', async () => {
    localStorage.setItem(
      'talkup.newsBanner',
      JSON.stringify({ state: { seen: 'offer-as-text' }, version: 0 }),
    );
    await useNewsBannerStore.persist.rehydrate();
    render(<NewsBanner />);
    expect(screen.queryByText(title)).toBeNull();
  });

  it('opens its page even when the storage is full', () => {
    const setItem = vi
      .spyOn(Storage.prototype, 'setItem')
      .mockImplementation(() => {
        throw new DOMException('full', 'QuotaExceededError');
      });
    // React reports the error of the handler on the window.
    const onError = vi.fn((event: Event) => event.preventDefault());
    window.addEventListener('error', onError);
    try {
      render(<NewsBanner />);
      fireEvent.click(screen.getByRole('button', { name: 'Try it' }));
      expect(setItem).toHaveBeenCalled();
      expect(navigate).toHaveBeenCalledOnce();
    } finally {
      window.removeEventListener('error', onError);
      setItem.mockRestore();
    }
  });

  it('is not shown on the page it opens', () => {
    view.pathname = '/cv-analysis';
    render(<NewsBanner />);
    expect(screen.queryByText(title)).toBeNull();
  });

  it('is not for the organization view', () => {
    view.contextType = 'organization';
    render(<NewsBanner />);
    expect(screen.queryByText(title)).toBeNull();
  });
});
