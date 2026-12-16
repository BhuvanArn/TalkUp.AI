import { appVersionClipboardText, getAppVersion } from './app-version';

const SHA = '01fb5519c0ffee0123456789abcdef0123456789';

describe('getAppVersion', () => {
  it('shortens the commit and parses the build time', () => {
    const version = getAppVersion({
      VITE_APP_COMMIT_SHA: SHA,
      VITE_APP_BUILD_TIME: '2026-12-14T17:02:11.000Z',
    });
    expect(version.commit).toBe(SHA);
    expect(version.shortCommit).toBe('01fb551');
    expect(version.builtAt?.toISOString()).toBe('2026-12-14T17:02:11.000Z');
  });

  it('returns nulls when the build could not tell', () => {
    expect(
      getAppVersion({ VITE_APP_COMMIT_SHA: '  ', VITE_APP_BUILD_TIME: 'nope' }),
    ).toEqual({ commit: null, shortCommit: null, builtAt: null });
    expect(getAppVersion({})).toEqual({
      commit: null,
      shortCommit: null,
      builtAt: null,
    });
  });

  it('is defined by vite.config.ts in tests too', () => {
    const version = getAppVersion();
    expect(version.builtAt).toBeInstanceOf(Date);
    // A git checkout gives a 40-char SHA; a tarball without .git gives null.
    expect(
      version.commit === null || /^[0-9a-f]{40}$/.test(version.commit),
    ).toBe(true);
  });
});

describe('appVersionClipboardText', () => {
  it('gives the full SHA and the ISO build time', () => {
    expect(
      appVersionClipboardText({
        commit: SHA,
        shortCommit: '01fb551',
        builtAt: new Date('2026-12-14T17:02:11.000Z'),
      }),
    ).toBe(`TalkUp web ${SHA} (built 2026-12-14T17:02:11.000Z)`);
  });

  it('says unknown without a commit, and drops a missing time', () => {
    expect(
      appVersionClipboardText({
        commit: null,
        shortCommit: null,
        builtAt: null,
      }),
    ).toBe('TalkUp web unknown');
  });
});
