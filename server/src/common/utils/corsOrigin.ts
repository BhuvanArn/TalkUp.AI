const LOCALHOST_PATTERN = /^localhost$|^127\.0\.0\.1$|^\[::1\]$/;

/**
 * Vercel URLs of our team (`talkups-projects-b87b95a0`), for both projects
 * (`talk-up-ai-dev`, `talk-up-ai-prod`): branch URLs
 * (`talk-up-ai-dev-git-<branch>-talkups-projects-b87b95a0.vercel.app`) and
 * deployment URLs (`talk-up-ai-<hash>-talkups-projects-b87b95a0.vercel.app`).
 * Anchored on the team suffix so other teams' usual URLs stay refused. It is not
 * a proof of ownership: any account can name a project so that its default
 * `<project>.vercel.app` host ends with our suffix. Hence opt-in, off in prod.
 */
const VERCEL_TEAM_PATTERN =
  /^talk-up-ai-[a-z0-9-]+-talkups-projects-b87b95a0\.vercel\.app$/;

/** Prod SPA and API hosts. Other origins (e.g. `www.`) go in `CORS_ORIGIN`. */
const PRODUCTION_PATTERN = /^(?:api\.)?talkupai\.online$/;

export interface CorsOriginEnv {
  /** `*`, or a comma-separated list of exact origins. */
  CORS_ORIGIN?: string;
  /** `true` to also allow our team's Vercel URLs (staging and PR backends only). */
  CORS_ALLOW_VERCEL_PREVIEWS?: string;
}

/**
 * Builds the CORS origin check. `CORS_ORIGIN=*` allows every origin; otherwise
 * the listed origins, localhost and `talkupai.online` hosts are allowed, plus
 * our team's Vercel URLs when `CORS_ALLOW_VERCEL_PREVIEWS=true`.
 * A refused or malformed origin returns `false` (no CORS headers), never throws,
 * so the preflight gets a normal response instead of a 500.
 */
export function createCorsOriginCheck(
  env: CorsOriginEnv,
): (origin: string | undefined) => boolean {
  if (env.CORS_ORIGIN?.trim() === "*") return () => true;

  const allowedOrigins = new Set(
    (env.CORS_ORIGIN ?? "")
      .split(",")
      .map((origin) => origin.trim())
      .filter(Boolean),
  );
  const allowVercelPreviews =
    env.CORS_ALLOW_VERCEL_PREVIEWS?.trim().toLowerCase() === "true";

  return (origin) => {
    // Same-origin GETs and non-browser requests send no Origin header.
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
    if (
      allowVercelPreviews &&
      url.protocol === "https:" &&
      VERCEL_TEAM_PATTERN.test(hostname)
    ) {
      return true;
    }
    return PRODUCTION_PATTERN.test(hostname);
  };
}
