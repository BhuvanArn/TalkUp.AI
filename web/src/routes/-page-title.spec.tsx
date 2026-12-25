import { changeLanguage } from '@/i18n';
import { act, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { PageTitle } from './-page-title';

type Match = { routeId: string; status?: string; globalNotFound?: boolean };
let matches: Match[] = [];

vi.mock('@tanstack/react-router', () => ({
  useRouterState: ({ select }: any) => select({ matches }),
}));

const at = (routeId: string): Match[] => [{ routeId: '__root__' }, { routeId }];

describe('PageTitle', () => {
  afterEach(async () => {
    await act(async () => {
      await changeLanguage('en');
    });
  });

  it('names the page, in the language of the app', async () => {
    matches = at('/applications/');
    render(<PageTitle />);
    expect(document.title).toBe('Applications | TalkUp');
    await act(async () => {
      await changeLanguage('fr');
    });
    expect(document.title).toBe('Candidatures | TalkUp');
  });

  it('announces the pages after the first one', () => {
    matches = [];
    const { rerender } = render(<PageTitle />);
    matches = at('/login');
    rerender(<PageTitle />);
    expect(screen.getByTestId('page-announcer')).toBeEmptyDOMElement();
    matches = at('/register');
    rerender(<PageTitle />);
    expect(screen.getByTestId('page-announcer')).toHaveTextContent(
      'Register | TalkUp',
    );
  });

  it('names a page that does not exist', () => {
    matches = [{ routeId: '__root__', globalNotFound: true }];
    render(<PageTitle />);
    expect(document.title).toBe('Page not found | TalkUp');
  });

  it('keeps the product name on a route that only redirects', () => {
    matches = at('/simulations');
    render(<PageTitle />);
    expect(document.title).toBe('TalkUp');
  });
});
