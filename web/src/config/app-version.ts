/**
 * The version of the running web app, as testers report it: the commit it was
 * built from and when. Both are injected at build time by `vite.config.ts`
 * (`define`); `web/package.json` stays at 0.0.0 and says nothing.
 */
export interface AppVersion {
  /**
   * Full commit SHA, or null when the build could not tell (no git, no
   * Vercel). In dev it is HEAD when the dev server started: it does not follow
   * later commits and does not say whether the working tree is dirty.
   */
  commit: string | null;
  /** First 7 characters of the commit, as GitHub shows it */
  shortCommit: string | null;
  /** When the bundle was built (dev: when the dev server started) */
  builtAt: Date | null;
}

const SHORT_SHA_LENGTH = 7;

type VersionEnv = Pick<
  ImportMetaEnv,
  'VITE_APP_COMMIT_SHA' | 'VITE_APP_BUILD_TIME'
>;

export const getAppVersion = (
  env: VersionEnv = import.meta.env,
): AppVersion => {
  const commit = env.VITE_APP_COMMIT_SHA?.trim() || null;
  const time = env.VITE_APP_BUILD_TIME
    ? new Date(env.VITE_APP_BUILD_TIME)
    : null;
  return {
    commit,
    shortCommit: commit ? commit.slice(0, SHORT_SHA_LENGTH) : null,
    builtAt: time && !Number.isNaN(time.getTime()) ? time : null,
  };
};

/**
 * What "copy the version" puts in the clipboard: language-independent, so a
 * report reads the same whoever pastes it. Full SHA and ISO time (UTC).
 * e.g. `TalkUp web 01fb5519c0ffee… (built 2026-12-14T17:02:11.000Z)`
 */
export const appVersionClipboardText = (version: AppVersion): string => {
  const commit = version.commit ?? 'unknown';
  return version.builtAt
    ? `TalkUp web ${commit} (built ${version.builtAt.toISOString()})`
    : `TalkUp web ${commit}`;
};
