import { Injectable, Logger, NestMiddleware } from "@nestjs/common";
import { Request, Response, NextFunction } from "express";

/**
 * The token of a private link opens the calendar feed or the shared note: it
 * stays out of logs. Routes ignore the case, so this does too.
 */
const SHARE_TOKEN = /(\/(?:calendar|shared-notes)\/)[^/?]+/i;

// logs all requests to the console after they are finished
@Injectable()
export class LoggerMiddleware implements NestMiddleware {
  private logger = new Logger("APP");

  use(req: Request, res: Response, next: NextFunction): void {
    const userAgent = req.get("user-agent") ?? "";

    res.on("finish", () => {
      const contentLength = res.get("content-length");

      this.logger.log(
        `${req.method} ${req.originalUrl?.replace(SHARE_TOKEN, "$1***")} ${res.statusCode} ${contentLength} - ${userAgent} ${req.ip}`,
      );
    });

    next();
  }
}
