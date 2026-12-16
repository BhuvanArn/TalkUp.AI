import { changeLanguage } from '@/i18n';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { vi } from 'vitest';

import { AppVersionItem } from './app-version-item';

const SHA = '01fb5519c0ffee0123456789abcdef0123456789';
const VERSION = {
  commit: SHA,
  shortCommit: '01fb551',
  // Local noon: 14 Dec whatever the machine's time zone (NZ is UTC+13 now).
  builtAt: new Date(2026, 11, 14, 12),
};

describe('AppVersionItem', () => {
  let writeText: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    });
  });

  afterEach(async () => {
    vi.useRealTimers();
    await changeLanguage('en');
  });

  it('shows the short commit and the build date as a menu item', () => {
    render(<AppVersionItem version={VERSION} />);
    const item = screen.getByRole('menuitem', {
      name: /Version 01fb551 · Dec 14, 2026/,
    });
    expect(item).toHaveAccessibleName(
      'Version 01fb551 · Dec 14, 2026 Copy version',
    );
  });

  it('formats the date in French', async () => {
    await changeLanguage('fr');
    render(<AppVersionItem version={VERSION} />);
    expect(
      screen.getByText('Version 01fb551 · 14 déc. 2026'),
    ).toBeInTheDocument();
  });

  it('says unknown when the build has no commit', () => {
    render(
      <AppVersionItem
        version={{ commit: null, shortCommit: null, builtAt: null }}
      />,
    );
    expect(screen.getByText('Version unknown')).toBeInTheDocument();
  });

  // A build without git still knows its date: "Version unknown · <date>".
  it('keeps the build date when the commit is unknown', async () => {
    await changeLanguage('fr');
    render(
      <AppVersionItem
        version={{ ...VERSION, commit: null, shortCommit: null }}
      />,
    );
    expect(
      screen.getByText('Version inconnue · 14 déc. 2026'),
    ).toBeInTheDocument();
  });

  it('copies the full version, then says so for two seconds', async () => {
    vi.useFakeTimers();
    render(<AppVersionItem version={VERSION} />);
    await act(async () => {
      fireEvent.click(screen.getByRole('menuitem'));
    });

    expect(writeText).toHaveBeenCalledWith(
      `TalkUp web ${SHA} (built ${VERSION.builtAt.toISOString()})`,
    );
    expect(screen.getByRole('menuitem')).toHaveAccessibleName('Version copied');
    // Announced by the live region.
    expect(
      screen.getByText('Version copied', { selector: '[aria-live]' }),
    ).toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(2000);
    });
    expect(screen.getByRole('menuitem')).toHaveAccessibleName(
      'Version 01fb551 · Dec 14, 2026 Copy version',
    );
  });

  it('restarts the delay on a second click', async () => {
    vi.useFakeTimers();
    render(<AppVersionItem version={VERSION} />);
    await act(async () => {
      fireEvent.click(screen.getByRole('menuitem'));
    });
    act(() => {
      vi.advanceTimersByTime(1500);
    });
    await act(async () => {
      fireEvent.click(screen.getByRole('menuitem'));
    });
    act(() => {
      vi.advanceTimersByTime(1500);
    });
    // 3 s after the first click, 1.5 s after the second: still shown.
    expect(screen.getByRole('menuitem')).toHaveAccessibleName('Version copied');
    expect(writeText).toHaveBeenCalledTimes(2);

    act(() => {
      vi.advanceTimersByTime(500);
    });
    expect(screen.getByRole('menuitem')).toHaveAccessibleName(
      'Version 01fb551 · Dec 14, 2026 Copy version',
    );
  });

  it('says it could not copy when the clipboard refuses', async () => {
    writeText.mockRejectedValue(new Error('denied'));
    render(<AppVersionItem version={VERSION} />);
    await act(async () => {
      fireEvent.click(screen.getByRole('menuitem'));
    });
    expect(screen.getByRole('menuitem')).toHaveAccessibleName('Could not copy');
  });
});
