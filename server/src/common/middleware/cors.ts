import type { INestApplication } from "@nestjs/common";
import type { NextFunction, Request, Response } from "express";

import { createCorsOriginCheck } from "@common/utils/corsOrigin";

/** Methods a cross-site page can send without a preflight that change state. */
const UNSAFE_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

/**
 * Enables CORS on the app from the environment (`CORS_ORIGIN`,
 * `CORS_ALLOW_VERCEL_PREVIEWS`, `CORS_METHODS`, `CORS_ALLOWED_HEADERS`,
 * `CORS_EXPOSED_HEADERS`).
 *
 * A refused origin gets no CORS headers and no 500: the origin callback
 * answers `false` instead of an error. The `cors` package then lets the
 * request through to the routes, so a guard answers 403 to a refused origin on
 * unsafe methods: otherwise a cross-site form POST would run its handler, with
 * the session cookie wherever `COOKIE_SAMESITE=none`.
 */
export function configureCors(
  app: INestApplication,
  env: NodeJS.ProcessEnv,
): void {
  const isAllowedOrigin = createCorsOriginCheck(env);

  app.use((req: Request, res: Response, next: NextFunction) => {
    // The answer depends on Origin, allowed or not: keep caches from mixing them.
    res.vary("Origin");
    const origin = req.headers.origin;
    if (origin && UNSAFE_METHODS.has(req.method) && !isAllowedOrigin(origin)) {
      res.status(403).json({ statusCode: 403, message: "Origin not allowed" });
      return;
    }
    next();
  });

  app.enableCors({
    origin: (
      origin: string | undefined,
      callback: (err: Error | null, allow?: boolean) => void,
    ) => callback(null, isAllowedOrigin(origin)),
    methods: env.CORS_METHODS ?? "GET,PUT,PATCH,POST,DELETE",
    allowedHeaders:
      env.CORS_ALLOWED_HEADERS ?? "Content-Type,Accept,Authorization",
    exposedHeaders:
      env.CORS_EXPOSED_HEADERS ?? "Content-Type,Accept,Authorization",
    credentials: true,
  });
}
