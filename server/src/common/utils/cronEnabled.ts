/**
 * Whether a scheduled job should run. The given env var wins when it is set to
 * `true` or `false`; otherwise the job is off in Railway PR preview
 * environments (`RAILWAY_ENVIRONMENT_NAME` ending in `-pr-<n>`), so idle
 * previews stay quiet and App Sleeping can suspend them.
 */
export function isCronEnabled(envVar: string): boolean {
  const explicit = process.env[envVar]?.trim().toLowerCase();
  if (explicit === "true") return true;
  if (explicit === "false") return false;

  const railwayEnv = process.env.RAILWAY_ENVIRONMENT_NAME ?? "";
  return !/-pr-\d+$/i.test(railwayEnv);
}
