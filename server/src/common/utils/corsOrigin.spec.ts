import { createCorsOriginCheck } from "./corsOrigin";

describe("createCorsOriginCheck", () => {
  const isAllowed = createCorsOriginCheck({});
  const withPreviews = createCorsOriginCheck({
    CORS_ALLOW_VERCEL_PREVIEWS: "true",
  });

  it("allows requests without an Origin header", () => {
    expect(isAllowed(undefined)).toBe(true);
    expect(isAllowed("")).toBe(true);
  });

  it("allows every origin when CORS_ORIGIN is *", () => {
    const allowAll = createCorsOriginCheck({ CORS_ORIGIN: "*" });
    expect(allowAll("https://evil.example.com")).toBe(true);
    expect(allowAll("not a url")).toBe(true);
  });

  it("allows the exact origins listed in CORS_ORIGIN, trimmed", () => {
    const check = createCorsOriginCheck({
      CORS_ORIGIN: " https://a.example.com , https://b.example.com:8443,, ",
    });
    expect(check("https://a.example.com")).toBe(true);
    expect(check("https://b.example.com:8443")).toBe(true);
    expect(check("https://b.example.com")).toBe(false);
    expect(check("https://c.example.com")).toBe(false);
  });

  it.each([
    "http://localhost:8080",
    "http://localhost",
    "http://127.0.0.1:5173",
    "http://[::1]:3000",
  ])("allows local origin %s", (origin) => {
    expect(isAllowed(origin)).toBe(true);
  });

  it.each([
    // talk-up-ai-dev branch URLs (staging and feature branches)
    "https://talk-up-ai-dev-git-staging-talkups-projects-b87b95a0.vercel.app",
    // long branch names are truncated with a hash by Vercel (real URL)
    "https://talk-up-ai-dev-git-256-bug-cor-9cd09d-talkups-projects-b87b95a0.vercel.app",
    // deployment URLs of both projects
    "https://talk-up-ai-dev-a1b2c3d4e-talkups-projects-b87b95a0.vercel.app",
    "https://talk-up-ai-okt042vqn-talkups-projects-b87b95a0.vercel.app",
    "https://talk-up-ai-prod-git-main-talkups-projects-b87b95a0.vercel.app",
  ])("allows our team's Vercel origin %s only when opted in", (origin) => {
    expect(withPreviews(origin)).toBe(true);
    expect(isAllowed(origin)).toBe(false);
  });

  it.each(["true", " TRUE "])(
    "reads CORS_ALLOW_VERCEL_PREVIEWS=%j as on",
    (value) => {
      const check = createCorsOriginCheck({
        CORS_ALLOW_VERCEL_PREVIEWS: value,
      });
      expect(
        check(
          "https://talk-up-ai-dev-git-staging-talkups-projects-b87b95a0.vercel.app",
        ),
      ).toBe(true);
    },
  );

  it.each(["false", "1", "yes", ""])(
    "reads CORS_ALLOW_VERCEL_PREVIEWS=%j as off",
    (value) => {
      const check = createCorsOriginCheck({
        CORS_ALLOW_VERCEL_PREVIEWS: value,
      });
      expect(
        check(
          "https://talk-up-ai-dev-git-staging-talkups-projects-b87b95a0.vercel.app",
        ),
      ).toBe(false);
    },
  );

  it.each([
    // another team, same project name
    "https://talk-up-ai-dev-git-staging-other-team.vercel.app",
    // our team suffix, but not under vercel.app
    "https://talk-up-ai-dev-git-x-talkups-projects-b87b95a0.vercel.app.evil.com",
    // suffix in a subdomain of another vercel.app host
    "https://talk-up-ai-x-talkups-projects-b87b95a0.evil.vercel.app",
    // another project of our team
    "https://other-app-git-main-talkups-projects-b87b95a0.vercel.app",
    // the old, never-matching pattern
    "https://preview.talk-up-ai.vercel.app",
    // plain http
    "http://talk-up-ai-dev-git-staging-talkups-projects-b87b95a0.vercel.app",
  ])("refuses Vercel-like origin %s, even when opted in", (origin) => {
    expect(withPreviews(origin)).toBe(false);
  });

  it.each([
    "https://talkupai.online",
    "https://api.talkupai.online",
    "https://TalkUpAI.online",
  ])("allows production origin %s", (origin) => {
    expect(isAllowed(origin)).toBe(true);
  });

  it.each([
    "https://evil.talkupai.online",
    "https://talkupai.online.evil.com",
    "https://nottalkupai.online",
    "https://staging-api.talkupai.online",
  ])("refuses look-alike origin %s", (origin) => {
    expect(isAllowed(origin)).toBe(false);
  });

  it.each(["null", "not a url", "://missing-scheme"])(
    "refuses malformed origin %s without throwing",
    (origin) => {
      expect(() => isAllowed(origin)).not.toThrow();
      expect(isAllowed(origin)).toBe(false);
    },
  );
});
