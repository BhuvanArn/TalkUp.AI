const LOCALHOST_PATTERN = /^localhost$|^127\.0\.0\.1$|^\[::1\]$/;

/**
 * Vercel URLs of our team (`talkups-projects-b87b95a0`), for both projects
 * (`talk-up-ai-dev`, `talk-up-ai-prod`): branch URLs
 * (`talk-up-ai-dev-git-<branch>-talkups-projects-b87b95a0.vercel.app`) and
 * deployment URLs (`talk-up-ai-<hash>-talkups-projects-b87b95a0.vercel.app`).
 * Anchored on the team suffix so other teams' `*.vercel.app` stay refused.
 */
const VERCEL_TEAM_PATTERN =
  /^talk-up-ai-[a-z0-9-]+-talkups-projects-b87b95a0\.vercel\.app$/;

/** Prod SPA, plus the API hosts (their Swagger UI calls the API from its own origin). */
const PRODUCTION_PATTERN = /^(?:(?:staging-)?api\.)?talkupai\.online$/;

/**
 * Builds the CORS origin check from `CORS_ORIGIN`: `*` allows every origin,
 * otherwise a comma-separated list of exact origins is allowed on top of
 * localhost, our team's Vercel URLs and `talkupai.online` hosts.
 * A refused or malformed origin returns `false` (no CORS headers), never throws,
 * so the preflight gets a normal response instead of a 500.
 */
export function createCorsOriginCheck(
  corsOrigin: string | undefined,
): (origin: string | undefined) => boolean {
  if (corsOrigin?.trim() === "*") return () => true;

  const allowedOrigins = new Set(
    (corsOrigin ?? "")
      .split(",")
      .map((origin) => origin.trim())
      .filter(Boolean),
  );

  return (origin) => {
    // Same-origin and non-browser requests send no Origin header.
    if (!origin) return true;
    if (allowedOrigins.has(origin)) return true;

    let url: URL;
    try {
      url = new URL(origin);
    } catch {
      return false;
    }
    const hostname = url.hostname.toLowerCase();

    if (LOCALHOST_PATTERN.test(hostname)) return true;
    if (url.protocol === "https:" && VERCEL_TEAM_PATTERN.test(hostname)) {
      return true;
    }
    return PRODUCTION_PATTERN.test(hostname);
  };
}
